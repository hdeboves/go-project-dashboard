import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isAllowedWorkspaceEmail } from "@/lib/auth/session";
import { checkCodeProjetConflict } from "@/lib/isolation/cp-guard";
import { getOrCreateKrispWebhookSecret } from "@/lib/krisp/krisp-service";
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

import { GET as getAudit } from "@/app/api/admin/audit/route";
import { POST as postBackup } from "@/app/api/admin/backups/route";
import { GET as getGlobalCalendar } from "@/app/api/calendar/global/route";
import { POST as postKrispWebhook } from "@/app/api/integrations/krisp/webhook/route";
import { GET as getBudget, DELETE as deleteBudget } from "@/app/api/projects/[id]/budget/route";
import { POST as postBudget } from "@/app/api/projects/[id]/budget/route";
import { POST as postDrive } from "@/app/api/projects/[id]/drive/route";
import { GET as getInvoices, POST as postInvoice } from "@/app/api/projects/[id]/invoices/route";
import {
  DELETE as deleteInvoice,
  PATCH as patchInvoice,
} from "@/app/api/projects/[id]/invoices/[invoiceId]/route";
import { POST as postEmailPreview } from "@/app/api/projects/[id]/invoices/[invoiceId]/email-preview/route";
import { POST as postValidateInvoice } from "@/app/api/projects/[id]/invoices/[invoiceId]/validate/route";
import { POST as postVeille } from "@/app/api/projects/[id]/retroplanning/veille/route";
import { POST as postProject } from "@/app/api/projects/route";
import { POST as postQuotes } from "@/app/api/projects/[id]/quotes/route";
import { GET as getTeamWorkload } from "@/app/api/team/workload/route";
import { GET as getUsers, PATCH as patchUser } from "@/app/api/users/route";
import { GET as getVendors } from "@/app/api/vendors/route";

describe("Tier 2 — Auth, RBAC, Per-User Isolation, CP Guard, Concurrency, IDOR & 412 Preconditions", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    harness.teardown();
  });

  it("enforces strict 401 UNAUTHORIZED when REQUIRE_AUTH=1 and session cookie is absent", async () => {
    const admin = await harness.createUser({
      email: "owner@gamersorigin.com",
      role: "ADMIN",
    });
    harness.setSessionUser(admin);
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326401",
        client: "Auth Test",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    // Drop session and enforce strict auth
    harness.setSessionUser(null);
    harness.setStrictAuth(true);

    const checks = [
      await postProject(
        jsonRequest("http://localhost/api/projects", "POST", {
          codeProjet: "326499",
          client: "Unauth Test",
          nomJeu: "Fortnite",
          seedBlankTemplates: false,
        })
      ),
      await getBudget(
        jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "GET"),
        { params: Promise.resolve({ id: project.id }) }
      ),
      await getUsers(),
      await getVendors(),
      await getTeamWorkload(),
      await getGlobalCalendar(),
      await getAudit(),
      await postBackup(),
    ];

    for (const res of checks) {
      expect(res.status).toBe(401);
      const body = (await res.json()) as { code?: string };
      expect(body.code).toBe("UNAUTHORIZED");
    }
  });

  it("enforces RBAC: 403 ADMIN_ONLY, 403 PROJECT_ACCESS_DENIED, 403 PROJECT_READ_ONLY & workspace email domains", async () => {
    expect(isAllowedWorkspaceEmail("pm@gamersorigin.com")).toBe(true);
    expect(isAllowedWorkspaceEmail("crea@lintrus.fr")).toBe(true);
    expect(isAllowedWorkspaceEmail("hacker@gmail.com")).toBe(false);
    expect(isAllowedWorkspaceEmail("phish@evil-gamersorigin.com")).toBe(false);

    const owner = await harness.createUser({
      email: "pm1@gamersorigin.com",
      role: "CHEF_DE_PROJET",
    });
    const viewer = await harness.createUser({
      email: "viewer@lintrus.fr",
      role: "MEMBER",
    });
    const outsider = await harness.createUser({
      email: "outsider@gamersorigin.com",
      role: "MEMBER",
    });

    harness.setSessionUser(owner);
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326402",
        client: "RBAC Client",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };
    await harness.prisma.projectMember.create({
      data: { projectId: project.id, userId: viewer.id, role: "VIEWER" },
    });

    // MEMBER cannot access admin routes or change user roles
    harness.setSessionUser(viewer);
    const auditRes = await getAudit();
    expect(auditRes.status).toBe(403);
    expect(((await auditRes.json()) as { code?: string }).code).toBe("ADMIN_ONLY");

    const patchRoleRes = await patchUser(
      jsonRequest("http://localhost/api/users", "PATCH", {
        userId: outsider.id,
        role: "ADMIN",
      })
    );
    expect(patchRoleRes.status).toBe(403);
    expect(((await patchRoleRes.json()) as { code?: string }).code).toBe("ADMIN_ONLY");

    // VIEWER can read budget, blocked from mutating budget (403 PROJECT_READ_ONLY)
    const viewBudget = await getBudget(
      jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "GET"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(viewBudget.status).toBe(200);

    const editBudget = await postBudget(
      jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "POST", {
        category: "PROD",
        objet: "Blocked",
        preOpTotalHt: 100,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(editBudget.status).toBe(403);
    expect(((await editBudget.json()) as { code?: string }).code).toBe(
      "PROJECT_READ_ONLY"
    );

    // Non-member outsider gets 403 PROJECT_ACCESS_DENIED
    harness.setSessionUser(outsider);
    const outsiderRes = await getBudget(
      jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "GET"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(outsiderRes.status).toBe(403);
    expect(((await outsiderRes.json()) as { code?: string }).code).toBe(
      "PROJECT_ACCESS_DENIED"
    );
  });

  it("isolates pending invoices per uploader (403 INVOICE_FORBIDDEN) until VALIDATED", async () => {
    const pm1 = await harness.createUser({
      email: "pm-a@gamersorigin.com",
      role: "CHEF_DE_PROJET",
    });
    const pm2 = await harness.createUser({
      email: "pm-b@gamersorigin.com",
      role: "CHEF_DE_PROJET",
    });

    harness.setSessionUser(pm1);
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326403",
        client: "Isolation Client",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };
    await harness.prisma.projectMember.create({
      data: { projectId: project.id, userId: pm2.id, role: "EDITOR" },
    });

    const blRes = await postBudget(
      jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "POST", {
        category: "PROD",
        objet: "Montage",
        preOpTotalHt: 1000,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { line } = (await blRes.json()) as { line: { id: string } };

    const pdf = createMinimalPdfBuffer(["CP 326403", "Montant HT: 400 EUR"]);
    const fd = new FormData();
    fd.append(
      "file",
      new File([new Uint8Array(pdf)], "326403_Private.pdf", {
        type: "application/pdf",
      })
    );
    fd.append("budgetLineId", line.id);
    const invRes = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, fd),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { invoice } = (await invRes.json()) as { invoice: { id: string } };

    // Switch to PM2: pending invoice must be invisible in GET /invoices and 403 INVOICE_FORBIDDEN on direct ops
    harness.setSessionUser(pm2);
    const pm2List = (await (
      await getInvoices(
        jsonRequest(`http://localhost/api/projects/${project.id}/invoices`, "GET"),
        { params: Promise.resolve({ id: project.id }) }
      )
    ).json()) as { invoices: unknown[] };
    expect(pm2List.invoices).toHaveLength(0);

    const pm2Preview = await postEmailPreview(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}/email-preview`,
        "POST",
        {}
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(pm2Preview.status).toBe(403);
    expect(((await pm2Preview.json()) as { code?: string }).code).toBe(
      "INVOICE_FORBIDDEN"
    );

    const pm2Patch = await patchInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}`,
        "PATCH",
        { amountHt: 999 }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(pm2Patch.status).toBe(403);

    const pm2Delete = await deleteInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}`,
        "DELETE"
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(pm2Delete.status).toBe(403);

    // Once PM1 validates, PM2 CAN see it in GET /invoices
    harness.setSessionUser(pm1);
    const valRes = await postValidateInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}/validate`,
        "POST",
        { budgetLineId: line.id, amountHt: 400 }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(valRes.status).toBe(200);

    harness.setSessionUser(pm2);
    const pm2ListAfter = (await (
      await getInvoices(
        jsonRequest(`http://localhost/api/projects/${project.id}/invoices`, "GET"),
        { params: Promise.resolve({ id: project.id }) }
      )
    ).json()) as { invoices: Array<{ id: string }> };
    expect(pm2ListAfter.invoices.map((i) => i.id)).toEqual([invoice.id]);
  });

  it("resists non-CP 6-digit false positives (SIRET, YYYYMMDD dates) while rejecting foreign CPs (409 CP_CONFLICT)", () => {
    const clean = checkCodeProjetConflict(
      "326027",
      null,
      "SIRET 82345678900014 Date 20260911 Ref 326027"
    );
    expect(clean.hasConflict).toBe(false);

    const conflict = checkCodeProjetConflict(
      "326027",
      "326018",
      "Facture Cristaline CP 326018"
    );
    expect(conflict.hasConflict).toBe(true);
    expect(conflict.conflictingCps).toContain("326018");
  });

  it("prevents concurrent double validation (409 VALIDATION_INPROGRESS) and guards IDOR/delete invariants", async () => {
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326404",
        client: "Concurrency",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };
    const otherRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326405",
        client: "Foreign Project",
        nomJeu: "LoL",
        seedBlankTemplates: false,
      })
    );
    const { project: otherProject } = (await otherRes.json()) as {
      project: { id: string };
    };

    const blRes = await postBudget(
      jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "POST", {
        category: "PROD",
        objet: "Design",
        preOpTotalHt: 1000,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { line } = (await blRes.json()) as { line: { id: string } };

    const foreignLineRes = await postBudget(
      jsonRequest(`http://localhost/api/projects/${otherProject.id}/budget`, "POST", {
        category: "PROD",
        objet: "Foreign Line",
        preOpTotalHt: 500,
      }),
      { params: Promise.resolve({ id: otherProject.id }) }
    );
    const { line: foreignLine } = (await foreignLineRes.json()) as {
      line: { id: string };
    };

    const foreignQuoteRes = await postQuotes(
      jsonRequest(`http://localhost/api/projects/${otherProject.id}/quotes`, "POST", {
        quoteNumber: "Q-FOREIGN",
        vendorName: "Other Vendor",
        amountHt: 500,
      }),
      { params: Promise.resolve({ id: otherProject.id }) }
    );
    const { quote: foreignQuote } = (await foreignQuoteRes.json()) as {
      quote: { id: string };
    };

    const pdf = createMinimalPdfBuffer(["CP 326404", "Montant HT: 500 EUR"]);
    const fd = new FormData();
    fd.append(
      "file",
      new File([new Uint8Array(pdf)], "326404_Concurrent.pdf", {
        type: "application/pdf",
      })
    );
    fd.append("budgetLineId", line.id);
    const invRes = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, fd),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { invoice } = (await invRes.json()) as { invoice: { id: string } };

    // Cross-project IDOR on PATCH /invoices/[id]
    const idorLineRes = await patchInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}`,
        "PATCH",
        { budgetLineId: foreignLine.id }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(idorLineRes.status).toBe(400);
    expect(((await idorLineRes.json()) as { code?: string }).code).toBe(
      "INVALID_BUDGET_LINE"
    );

    const idorQuoteRes = await patchInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}`,
        "PATCH",
        { quoteId: foreignQuote.id }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(idorQuoteRes.status).toBe(400);
    expect(((await idorQuoteRes.json()) as { code?: string }).code).toBe(
      "INVALID_QUOTE"
    );

    // Concurrent validation: simulate in-progress VALIDATING lock -> 409 VALIDATION_IN_PROGRESS
    await harness.prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: "VALIDATING" },
    });
    const concurrentRes = await postValidateInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}/validate`,
        "POST",
        { budgetLineId: line.id, amountHt: 500 }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(concurrentRes.status).toBe(409);
    expect(((await concurrentRes.json()) as { code?: string }).code).toBe(
      "VALIDATION_IN_PROGRESS"
    );

    // Reset to PENDING_VALIDATION -> validate -> then block delete of invoice & delete of budget line
    await harness.prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: "PENDING_VALIDATION" },
    });
    const okValRes = await postValidateInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}/validate`,
        "POST",
        { budgetLineId: line.id, amountHt: 500 }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(okValRes.status).toBe(200);

    const delProcessedInv = await deleteInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${invoice.id}`,
        "DELETE"
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: invoice.id }) }
    );
    expect(delProcessedInv.status).toBe(400);
    expect(((await delProcessedInv.json()) as { code?: string }).code).toBe(
      "INVOICE_ALREADY_PROCESSED"
    );

    const delUsedLine = await deleteBudget(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/budget?lineId=${line.id}`,
        "DELETE"
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(delUsedLine.status).toBe(409);
    expect(((await delUsedLine.json()) as { code?: string }).code).toBe(
      "BUDGET_LINE_HAS_INVOICES"
    );
  });

  it("rejects corrupt/oversize PDFs (422/413), Krisp 401/400, and 412 preconditions with zero DB corruption", async () => {
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326406",
        client: "Validation Client",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    // Corrupt PDF (missing %PDF-) -> 422 INVALID_PDF_FILE
    const corruptFd = new FormData();
    corruptFd.append(
      "file",
      new File([new Uint8Array(Buffer.from("NOT_A_PDF_123456"))], "bad.pdf", {
        type: "application/pdf",
      })
    );
    const corruptRes = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, corruptFd),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(corruptRes.status).toBe(422);
    expect(((await corruptRes.json()) as { code?: string }).code).toBe(
      "INVALID_PDF_FILE"
    );

    // Oversize PDF (> 10 Mo) -> 413 PDF_TOO_LARGE
    const bigBuf = Buffer.alloc(10 * 1024 * 1024 + 64, 0x20);
    Buffer.from("%PDF-1.4\n%%EOF").copy(bigBuf, 0);
    const bigRes = await postInvoice(
      jsonRequest(`http://localhost/api/projects/${project.id}/invoices`, "POST", {
        filename: "huge.pdf",
        mimeType: "application/pdf",
        fileBase64: bigBuf.toString("base64"),
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(bigRes.status).toBe(413);
    expect(((await bigRes.json()) as { code?: string }).code).toBe("PDF_TOO_LARGE");

    // Krisp invalid secret -> 401 KRISP_UNAUTHORIZED; empty summary -> 400 KRISP_EMPTY_CONTENT
    const secret = await getOrCreateKrispWebhookSecret(harness.prisma);
    const badSecretRes = await postKrispWebhook(
      jsonRequest(
        "http://localhost/api/integrations/krisp/webhook",
        "POST",
        { projectCode: "326406", summary: "Hello" },
        { "x-krisp-secret": "wrong-secret" }
      )
    );
    expect(badSecretRes.status).toBe(401);
    expect(((await badSecretRes.json()) as { code?: string }).code).toBe(
      "KRISP_UNAUTHORIZED"
    );

    const emptySummaryRes = await postKrispWebhook(
      jsonRequest(
        "http://localhost/api/integrations/krisp/webhook",
        "POST",
        { projectCode: "326406", title: "Empty", summary: "   " },
        { "x-krisp-secret": secret }
      )
    );
    expect(emptySummaryRes.status).toBe(400);
    expect(((await emptySummaryRes.json()) as { code?: string }).code).toBe(
      "KRISP_EMPTY_CONTENT"
    );

    // 412 Preconditions when respectCredentials: true and neither Google nor Gemini configured
    globalThis.__GO_TEST_BOUNDARY__ = {
      respectCredentials: true,
      googleGateway: harness.google,
      geminiClient: harness.gemini,
    };

    const noGoogleRes = await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(noGoogleRes.status).toBe(412);
    const noGoogleJson = (await noGoogleRes.json()) as {
      code?: string;
      setupUrl?: string;
    };
    expect(noGoogleJson.code).toBe("GOOGLE_NOT_CONNECTED");
    expect(noGoogleJson.setupUrl).toBe("/settings");
    expect(await harness.prisma.driveNode.count({ where: { projectId: project.id } })).toBe(
      0
    );

    await harness.seedGoogleConnection();
    const noGeminiRes = await postVeille(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning/veille`, "POST", {
        emails: [],
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(noGeminiRes.status).toBe(412);
    const noGeminiJson = (await noGeminiRes.json()) as {
      code?: string;
      setupUrl?: string;
    };
    expect(noGeminiJson.code).toBe("GEMINI_KEY_MISSING");
    expect(noGeminiJson.setupUrl).toBe("/settings");
  });
});
