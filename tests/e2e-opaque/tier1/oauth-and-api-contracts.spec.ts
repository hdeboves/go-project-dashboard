import { expect, test } from "@playwright/test";
import { R4_OAUTH_RULES } from "../helpers/constants";
import {
  LiveApiClient,
  assertNoSecretLeakage,
} from "../helpers/live-client";

test.describe("Tier 1 — OAuth Scopes (R4 Draft-First) & Live API Contracts", () => {
  test("GET /api/shell/status returns valid shell envelope without secrets", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);
    const res = await client.getShellStatus();

    expect(res.status).toBe(200);
    expect(res.data).not.toBeNull();
    expect(Array.isArray(res.data?.projects)).toBe(true);
    expect(typeof res.data?.oauthConfigured).toBe("boolean");
    expect(typeof res.data?.authRequired).toBe("boolean");
    expect(typeof res.data?.googleConnected).toBe("boolean");
    expect(typeof res.data?.geminiConfigured).toBe("boolean");
    expect(typeof res.data?.sandboxMode).toBe("boolean");
    expect(typeof res.data?.cpConflictCount).toBe("number");
    expect(typeof res.data?.extDriftCount).toBe("number");
    expect(typeof res.data?.pendingInvoicesCount).toBe("number");
    expect(typeof res.data?.lateTasksCount).toBe("number");

    assertNoSecretLeakage(res.data, "/api/shell/status");
  });

  test("GET /api/auth/session returns coherent session state", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);
    const res = await client.getAuthSession();

    expect(res.status).toBe(200);
    expect(res.data).not.toBeNull();
    expect(Array.isArray(res.data?.users)).toBe(true);
    expect(typeof res.data?.oauthConfigured).toBe("boolean");
    expect(typeof res.data?.authRequired).toBe("boolean");
    assertNoSecretLeakage(res.data, "/api/auth/session");
  });

  test("GET /api/templates returns all 5 project categories & global templates", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);
    const res = await client.getTemplates();

    expect(res.status).toBe(200);
    expect(res.data).not.toBeNull();
    const categories = res.data?.categories.map((c) => c.category) ?? [];
    expect(categories).toEqual(
      expect.arrayContaining([
        "JEU",
        "YOUTUBE",
        "PROD_CREA",
        "EVENEMENT",
        "SPONSOR",
      ])
    );
    expect(Array.isArray(res.data?.retroTasks)).toBe(true);
    expect((res.data?.retroTasks.length ?? 0)).toBeGreaterThan(0);
    expect(res.data?.weeklyTemplate).toBeTruthy();
  });

  test("GET /api/integrations/krisp/webhook returns public integration hint", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);
    const res = await client.getKrispWebhookHint();

    expect(res.status).toBe(200);
    expect(res.data?.ok).toBe(true);
    expect(res.data?.service).toMatch(/Krisp/i);
    assertNoSecretLeakage(res.data, "/api/integrations/krisp/webhook");
  });

  test("OAuth consent URL (mode=json & redirect) includes Workspace scopes and NEVER gmail.send", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);

    // 1. JSON mode
    const jsonRes = await client.getOAuthStartJson();
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.data?.authUrl).toBeTruthy();

    const parsedJsonUrl = new URL(jsonRes.data!.authUrl!);
    expect(parsedJsonUrl.origin).toBe("https://accounts.google.com");
    expect(parsedJsonUrl.searchParams.get("access_type")).toBe("offline");
    expect(parsedJsonUrl.searchParams.get("prompt")).toBe("consent");
    expect(parsedJsonUrl.searchParams.get("response_type")).toBe("code");
    expect(parsedJsonUrl.searchParams.get("state")?.length ?? 0).toBeGreaterThan(16);

    const grantedScopes = (parsedJsonUrl.searchParams.get("scope") ?? "")
      .split(/\s+/)
      .filter(Boolean);

    for (const requiredScope of R4_OAUTH_RULES.REQUIRED_WORKSPACE_SCOPES) {
      expect(
        grantedScopes,
        `Missing required Google Workspace scope: ${requiredScope}`
      ).toContain(requiredScope);
    }

    for (const forbidden of R4_OAUTH_RULES.FORBIDDEN_SCOPES) {
      expect(
        grantedScopes.some((s) => s.toLowerCase().includes(forbidden)),
        `R4 Draft-First VIOLATION: forbidden scope "${forbidden}" found in OAuth URL`
      ).toBe(false);
    }

    // 2. Redirect mode
    const redirectRes = await client.getOAuthStartRedirect();
    expect([302, 303, 307]).toContain(redirectRes.status());
    const locationHeader = redirectRes.headers()["location"] ?? "";
    expect(locationHeader).toContain("https://accounts.google.com/o/oauth2/v2/auth");
    expect(locationHeader.toLowerCase()).not.toContain("gmail.send");
  });

  test("Protected API endpoints fail closed with 401 when unauthenticated (never 500)", async ({
    request,
  }) => {
    const client = new LiveApiClient(request);
    const statusRes = await client.getShellStatus();
    const isAuthenticated = Boolean(statusRes.data?.currentUser);
    const authRequired = Boolean(statusRes.data?.authRequired);

    const protectedEndpoints = [
      "/api/users",
      "/api/vendors",
      "/api/team/workload",
      "/api/calendar/global",
      "/api/admin/audit",
      "/api/admin/backups",
      "/api/integrations/krisp/config",
    ];

    for (const endpoint of protectedEndpoints) {
      const res = await client.getJson(endpoint);
      expect(res.status, `Endpoint ${endpoint} must never 500`).toBeLessThan(500);

      if (authRequired && !isAuthenticated) {
        expect(
          res.status,
          `Unauthenticated request to ${endpoint} must fail closed with 401`
        ).toBe(401);
      } else {
        expect([200, 403]).toContain(res.status);
      }
      assertNoSecretLeakage(res.data, endpoint);
    }
  });
});
