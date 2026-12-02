import { expect, test } from "@playwright/test";
import {
  PROD_IMMUTABLE_IDS,
  PROTECTED_CONTAINER_IDS,
} from "../helpers/constants";
import {
  LiveApiClient,
  assertNoSecretLeakage,
} from "../helpers/live-client";
import { attachRuntimeMonitors } from "../helpers/ui-auditor";

test.describe("Tier 2 — Boundaries, 404s, Secret Masking & Unauthenticated Mutation Rejections", () => {
  test("Unknown page route (/nonexistent-e2e-route) returns 404 cleanly without pageerror or 500", async ({
    page,
  }) => {
    const monitor = attachRuntimeMonitors(page);
    try {
      const response = await page.goto("/nonexistent-e2e-route", {
        waitUntil: "domcontentloaded",
      });
      expect(response).not.toBeNull();
      expect(response?.status()).toBe(404);
      expect(monitor.serverErrors).toEqual([]);
      expect(monitor.pageErrors).toEqual([]);
    } finally {
      monitor.dispose();
    }
  });

  test("Unknown API route (/api/nonexistent-e2e-endpoint) returns 404 without stack trace leakage", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);
    const res = await client.getJson("/api/nonexistent-e2e-endpoint");

    expect(res.status).toBe(404);
    expect(res.rawText).not.toMatch(/at\s+\w+\s+\(|node_modules|PrismaClient/i);
  });

  test("GET /api/settings masks all secrets, omits gmail.send, and declares PROD_IMMUTABLE_IDS", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);
    const res = await client.getSettings();

    expect(res.status).toBe(200);
    expect(res.data).not.toBeNull();
    assertNoSecretLeakage(res.data, "/api/settings");

    const payload = res.data as {
      envStatus?: Record<
        string,
        { configured?: boolean; masked?: string | null }
      >;
      oauth?: { scope?: string };
      sandbox?: {
        sandboxMode?: boolean;
        sharedDriveId?: string;
        apresVenteFolderId?: string;
        prodImmutableIds?: string[];
      };
    };

    // Configured secrets must only expose masked strings containing ••••
    for (const key of ["googleClientId", "googleClientSecret", "geminiApiKey"]) {
      const entry = payload.envStatus?.[key];
      if (entry?.configured && entry.masked) {
        expect(entry.masked).toContain("••••");
      }
    }

    // Granted OAuth scope in settings must never include gmail.send
    expect((payload.oauth?.scope ?? "").toLowerCase()).not.toContain("gmail.send");

    // Sandbox guard must list immutable PROD folder/file IDs separately from protected containers
    const prodIds = payload.sandbox?.prodImmutableIds ?? [];
    for (const expectedId of PROD_IMMUTABLE_IDS) {
      expect(prodIds).toContain(expectedId);
    }
    const containerIds = [
      payload.sandbox?.sharedDriveId,
      payload.sandbox?.apresVenteFolderId,
    ].filter((id): id is string => Boolean(id));
    for (const expectedContainerId of PROTECTED_CONTAINER_IDS) {
      expect(containerIds).toContain(expectedContainerId);
      expect(prodIds).not.toContain(expectedContainerId);
    }
  });

  test("Unauthenticated mutations are rejected (401/403, never 200/201/500)", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);
    const statusRes = await client.getShellStatus();
    const isAuthenticated = Boolean(statusRes.data?.currentUser);
    const authRequired = Boolean(statusRes.data?.authRequired);

    test.skip(
      !authRequired || isAuthenticated,
      "Strict unauthenticated boundary test requires unauthenticated strict-auth environment"
    );

    const mutations: Array<{
      path: string;
      body: Record<string, unknown>;
    }> = [
      {
        // Empty payload prevents accidental DB mutation while verifying auth gate before validation
        path: "/api/projects",
        body: {},
      },
      {
        path: "/api/projects/fake-e2e-id/drive/sync-ext",
        body: { nodeIds: ["002.1"] },
      },
      {
        path: "/api/projects/fake-e2e-id/calendar",
        body: { calendarId: "primary" },
      },
      {
        path: "/api/projects/fake-e2e-id/invoices/fake-inv/validate",
        body: {},
      },
      {
        path: "/api/settings",
        body: { pennylaneEmail: "invalid-probe@example.com" },
      },
    ];

    for (const m of mutations) {
      const res = await client.postJson(m.path, m.body);
      expect(
        [401, 403],
        `Unauthenticated POST ${m.path} returned ${res.status} (${res.rawText.slice(0, 120)}) — expected 401 or 403`
      ).toContain(res.status);
    }
  });

  test("POST /api/integrations/krisp/webhook rejects missing or invalid x-krisp-secret with 401", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);

    const missingSecretRes = await client.postJson(
      "/api/integrations/krisp/webhook",
      { title: "Probe", summary: "Test" }
    );
    expect(missingSecretRes.status).toBe(401);
    expect((missingSecretRes.data as { code?: string } | null)?.code).toBe(
      "KRISP_UNAUTHORIZED"
    );

    const wrongSecretRes = await client.postJson(
      "/api/integrations/krisp/webhook",
      { title: "Probe", summary: "Test" },
      { "x-krisp-secret": "invalid-e2e-secret-probe" }
    );
    expect(wrongSecretRes.status).toBe(401);
    expect((wrongSecretRes.data as { code?: string } | null)?.code).toBe(
      "KRISP_UNAUTHORIZED"
    );
  });
});
