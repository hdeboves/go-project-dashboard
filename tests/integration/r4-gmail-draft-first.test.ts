import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GmailAdapter } from "@/lib/google/gmail";
import {
  GOOGLE_OAUTH_SCOPES,
  REQUIRED_SERVICE_SCOPES,
} from "@/lib/google/oauth";
import {
  createMinimalPdfBuffer,
  formDataRequest,
  jsonRequest,
  setupIntegrationHarness,
  type IntegrationHarness,
} from "./helpers/test-harness";

vi.mock("@/lib/prisma", async () => {
  const { getSharedInMemoryPrisma } = await import("./helpers/test-harness");
  return { prisma: getSharedInMemoryPrisma() };
});

vi.mock("next/headers", async () => {
  const { getTestCookieStore } = await import("./helpers/test-harness");
  return { cookies: async () => getTestCookieStore() };
});

import { GET as getOAuthStart } from "@/app/api/auth/google/start/route";
import { POST as postProject } from "@/app/api/projects/route";
import { POST as postDrive } from "@/app/api/projects/[id]/drive/route";
import { POST as postBudget } from "@/app/api/projects/[id]/budget/route";
import { POST as postInvoice } from "@/app/api/projects/[id]/invoices/route";
import { POST as postValidateInvoice } from "@/app/api/projects/[id]/invoices/[invoiceId]/validate/route";
import { POST as postWeekly } from "@/app/api/projects/[id]/weeklys/route";

describe("R4.3 — Gmail Strictly Draft-First (Zero gmail.send Scope or Auto-Send)", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    harness.teardown();
  });

  it("excludes gmail.send from GOOGLE_OAUTH_SCOPES, REQUIRED_SERVICE_SCOPES, and /api/auth/google/start?mode=json", async () => {
    const allScopes = [...GOOGLE_OAUTH_SCOPES, ...REQUIRED_SERVICE_SCOPES];
    expect(allScopes.some((s) => s.includes("gmail.send"))).toBe(false);
    expect(GOOGLE_OAUTH_SCOPES).toContain(
      "https://www.googleapis.com/auth/gmail.compose"
    );
    expect(GOOGLE_OAUTH_SCOPES).toContain(
      "https://www.googleapis.com/auth/gmail.readonly"
    );
    expect(GOOGLE_OAUTH_SCOPES).toContain(
      "https://www.googleapis.com/auth/gmail.modify"
    );

    process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";

    const oauthRes = await getOAuthStart(
      jsonRequest("http://localhost/api/auth/google/start?mode=json", "GET")
    );
    expect(oauthRes.status).toBe(200);
    const { authUrl } = (await oauthRes.json()) as { authUrl: string };
    expect(authUrl).not.toContain("gmail.send");
    expect(authUrl).toContain("gmail.compose");
  });

  it("exposes no sendMessage method on GmailAdapter and strips CRLF header injection in createDraft", async () => {
    expect("sendMessage" in GmailAdapter.prototype).toBe(false);

    const adapter = new GmailAdapter({ auth: {} as never });
    const apiRef = (
      adapter as unknown as {
        api: {
          users: {
            drafts: {
              create: (...args: unknown[]) => Promise<unknown>;
              send: (...args: unknown[]) => Promise<unknown>;
            };
            messages: {
              send: (...args: unknown[]) => Promise<unknown>;
            };
          };
        };
      }
    ).api;

    const draftSendSpy = vi.spyOn(apiRef.users.drafts, "send");
    const msgSendSpy = vi.spyOn(apiRef.users.messages, "send");
    const draftSpy = vi
      .spyOn(apiRef.users.drafts, "create")
      .mockResolvedValue({
        data: { id: "draft_safe_1", message: { id: "msg_safe_1" } },
      });

    await adapter.createDraft({
      to: "pennylane@example.com\r\nBcc: attacker@evil.com",
      cc: ["compta@gamersorigin.com\r\nX-Injected: true"],
      subject: "Facture Test\r\nBcc: spy@evil.com",
      textBody: "Corps du brouillon",
    });

    expect(draftSpy).toHaveBeenCalledTimes(1);
    expect(draftSendSpy).not.toHaveBeenCalled();
    expect(msgSendSpy).not.toHaveBeenCalled();
    const arg = draftSpy.mock.calls[0]?.[0] as {
      requestBody: { message: { raw: string } };
    };
    const decoded = Buffer.from(
      arg.requestBody.message.raw.replace(/-/g, "+").replace(/_/g, "/"),
      "base64"
    ).toString("utf8");
    const headerBlock = decoded.split("\r\n\r\n")[0] ?? "";
    expect(headerBlock).not.toMatch(/^Bcc:/im);
    expect(headerBlock).not.toMatch(/^X-Injected:/im);
  });

  it("uses users.drafts.create exclusively (sent: false, zero sent messages) during invoice validation and weekly generation", async () => {
    const createRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326097",
        client: "Draft Check",
        nomJeu: "Fortnite",
        isSandbox: true,
        provisionDrive: false,
      })
    );
    const { project } = (await createRes.json()) as { project: { id: string } };

    await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );

    const blRes = await postBudget(
      jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "POST", {
        category: "PRODUCTION",
        objet: "Développement Map",
        expenseType: "Externe",
        saleTotalHt: 4000,
        preOpTotalHt: 2000,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { line } = (await blRes.json()) as { line: { id: string } };

    const pdf = createMinimalPdfBuffer([
      "FACTURE F-9001",
      "CP 326097",
      "Prestataire: Studio Pixel",
      "Total HT: 1000.00 EUR",
    ]);
    const fd = new FormData();
    fd.append(
      "file",
      new File([new Uint8Array(pdf)], "326097_StudioPixel_F9001.pdf", {
        type: "application/pdf",
      })
    );
    fd.append("budgetLineId", line.id);

    const invRes = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, fd),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(invRes.status).toBe(201);
    const { invoice } = (await invRes.json()) as { invoice: { id: string } };

    const valRes = await postValidateInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}/validate`,
        "POST",
        {
          budgetLineId: line.id,
          vendorName: "Studio Pixel",
          amountHt: 1000,
        }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(valRes.status).toBe(200);
    const valJson = (await valRes.json()) as {
      pennylaneDraft: { draftId: string; sent: boolean };
    };
    expect(valJson.pennylaneDraft.sent).toBe(false);
    expect(valJson.pennylaneDraft.draftId).toBeTruthy();

    // Weekly generation also strictly creates a draft and never sends
    const weeklyRes = await postWeekly(
      jsonRequest(`http://localhost/api/projects/${project.id}/weeklys`, "POST", {
        nextStepsClient: ["Valider la V1"],
        nextStepsGo: ["Préparer la V2"],
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(weeklyRes.status).toBe(201);
    const weeklyJson = (await weeklyRes.json()) as {
      weekly: { gmailDraftId: string; status: string };
    };
    expect(weeklyJson.weekly.gmailDraftId).toBeTruthy();
    expect(weeklyJson.weekly.status).toBe("DRAFT");

    expect(harness.google.gmailLog.draftsCreated.length).toBe(2);
    expect(harness.google.gmailLog.messagesSentCount).toBe(0);
  });

  it("enforces non-tautological send traps on TrackedGoogleDouble.gmail (messagesSentCount increments and throws on any send attempt)", async () => {
    expect(harness.google.gmailLog.messagesSentCount).toBe(0);

    const gmailAny = harness.google.gmail as unknown as {
      sendMessage: (p: unknown) => Promise<unknown>;
      api: {
        users: {
          messages: { send: (p: unknown) => Promise<unknown> };
          drafts: { send: (p: unknown) => Promise<unknown> };
        };
      };
    };

    await expect(async () =>
      gmailAny.sendMessage({ to: "evil@example.com" })
    ).rejects.toThrow(/R4\.3 Violation/);
    expect(harness.google.gmailLog.messagesSentCount).toBe(1);

    await expect(async () =>
      gmailAny.api.users.messages.send({ raw: "abc" })
    ).rejects.toThrow(/R4\.3 Violation/);
    expect(harness.google.gmailLog.messagesSentCount).toBe(2);

    await expect(async () =>
      gmailAny.api.users.drafts.send({ id: "draft_1" })
    ).rejects.toThrow(/R4\.3 Violation/);
    expect(harness.google.gmailLog.messagesSentCount).toBe(3);

    await expect(
      harness.google.gmail.createDraft({
        to: "pennylane@example.com",
        subject: "Test",
        textBody: "Body",
        ...({ send: true } as Record<string, unknown>),
      })
    ).rejects.toThrow(/R4\.3 Violation/);
    expect(harness.google.gmailLog.messagesSentCount).toBe(4);
    expect(harness.google.gmailLog.sendAttempts).toHaveLength(4);
  });
});
