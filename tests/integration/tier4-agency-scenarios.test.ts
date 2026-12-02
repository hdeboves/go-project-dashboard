import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ValidationStatus } from "@/lib/drive/sync-policy";
import { PROD_IMMUTABLE_IDS } from "@/lib/google/sandbox-guard";
import { getOrCreateKrispWebhookSecret } from "@/lib/krisp/krisp-service";
import {
  createBudgetXlsxBuffer,
  createFortniteXlsxBuffer,
  createMinimalPdfBuffer,
  createMinimalPngBuffer,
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
import { POST as postKrispWebhook } from "@/app/api/integrations/krisp/webhook/route";
import { POST as postProject } from "@/app/api/projects/route";
import { PATCH as patchArchive } from "@/app/api/projects/[id]/archive/route";
import { POST as postBudgetImport } from "@/app/api/projects/[id]/budget/import/route";
import { GET as getBudget, POST as postBudget } from "@/app/api/projects/[id]/budget/route";
import { POST as postCalendar } from "@/app/api/projects/[id]/calendar/route";
import { POST as postSyncCascades } from "@/app/api/projects/[id]/calendar/sync-cascades/route";
import { POST as postDrive } from "@/app/api/projects/[id]/drive/route";
import { PATCH as patchDriveNode } from "@/app/api/projects/[id]/drive/nodes/[nodeId]/route";
import { GET as getInvoices, POST as postInvoice } from "@/app/api/projects/[id]/invoices/route";
import { POST as postEmailPreview } from "@/app/api/projects/[id]/invoices/[invoiceId]/email-preview/route";
import { POST as postValidateInvoice } from "@/app/api/projects/[id]/invoices/[invoiceId]/validate/route";
import { POST as postVigilance } from "@/app/api/projects/[id]/invoices/[invoiceId]/vigilance/route";
import { POST as postCreateTasks } from "@/app/api/projects/[id]/meetings/[meetingId]/create-tasks/route";
import { POST as postMember } from "@/app/api/projects/[id]/members/route";
import { POST as postQuotes } from "@/app/api/projects/[id]/quotes/route";
import { POST as postConsolidate } from "@/app/api/projects/[id]/reporting/consolidate/route";
import { POST as postFortnite } from "@/app/api/projects/[id]/reporting/fortnite/route";
import { POST as postGenerateSlides } from "@/app/api/projects/[id]/reporting/generate-slides/route";
import { POST as postInfluence } from "@/app/api/projects/[id]/reporting/influence/route";
import { PATCH as patchInfluence } from "@/app/api/projects/[id]/reporting/influence/[metricId]/route";
import { POST as postPublishExt } from "@/app/api/projects/[id]/reporting/publish-ext/route";
import { POST as postRetro } from "@/app/api/projects/[id]/retroplanning/route";
import { POST as postTalent } from "@/app/api/projects/[id]/talents/route";
import { POST as postWeekly } from "@/app/api/projects/[id]/weeklys/route";

describe("Tier 4 — Real-World GamersOrigin & L'Intrus Agency Scenarios (S1 & S2)", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    harness.teardown();
  });

  it("S1: Full GamersOrigin Esports / Fortnite Brand Map Lifecycle (326xxx Sandbox) with URSSAF Vault, Weekly, Reporting & Zero R4 Violations", async () => {
    const admin = await harness.createUser({
      email: "admin-s1@gamersorigin.com",
      name: "Admin S1",
      role: "ADMIN",
    });
    harness.setSessionUser(admin);

    // 1. Create JEU project -> Drive 61+8 + 4 talents
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326601",
        client: "GAMERSORIGIN",
        nomJeu: "Fortnite Brand Map",
        category: "JEU",
        isSandbox: true,
        seedBlankTemplates: false,
      })
    );
    expect(pRes.status).toBe(201);
    const { project } = (await pRes.json()) as { project: { id: string } };

    await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );
    for (const talent of ["Kalut", "Aksianka", "Allyson", "Wig"]) {
      const tRes = await postTalent(
        jsonRequest(`http://localhost/api/projects/${project.id}/talents`, "POST", {
          talentName: talent,
        }),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(tRes.status).toBe(201);
    }

    // 2. Import Budget .xlsx + Accepted Quote (5000 € HT)
    const budgetXlsx = await createBudgetXlsxBuffer([
      {
        category: "INFLUENCE",
        objet: "Cachet Talents Fortnite",
        expenseType: "Externe",
        saleTotalHt: 9000,
        preOpTotalHt: 5000,
      },
    ]);
    const bFd = new FormData();
    bFd.append(
      "file",
      new File([new Uint8Array(budgetXlsx)], "budget_326601.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
    );
    const bImpRes = await postBudgetImport(
      formDataRequest(`http://localhost/api/projects/${project.id}/budget/import`, bFd),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(bImpRes.status).toBe(200);
    const budgetData = (await (
      await getBudget(jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "GET"), {
        params: Promise.resolve({ id: project.id }),
      })
    ).json()) as { lines: Array<{ id: string }> };
    const lineId = budgetData.lines[0].id;

    await postQuotes(
      jsonRequest(`http://localhost/api/projects/${project.id}/quotes`, "POST", {
        quoteNumber: "1",
        vendorName: "Talent Agency SAS",
        amountHt: 5000,
        status: "ACCEPTE",
        budgetLineId: lineId,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );

    // 3. Invoice > 3 000 € HT (3500 € HT) -> upload URSSAF attestation -> cached in 6-month Vendor vault -> validate
    const inv1Pdf = createMinimalPdfBuffer(["FACTURE F-3500", "CP 326601", "Montant HT: 3500 EUR"]);
    const inv1Fd = new FormData();
    inv1Fd.append(
      "file",
      new File([new Uint8Array(inv1Pdf)], "326601_TalentAgency_1.pdf", {
        type: "application/pdf",
      })
    );
    inv1Fd.append("budgetLineId", lineId);
    harness.gemini.setNextInvoiceExtraction({
      prestataire: "Talent Agency SAS",
      numeroFacture: "F-3500",
      montantHT: 3500,
      tvaRate: 20,
      montantTTC: 4200,
      codeProjetDetecte: "326601",
    });
    const inv1Res = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, inv1Fd),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { invoice: inv1 } = (await inv1Res.json()) as { invoice: { id: string } };

    // Upload URSSAF attestation for >3000 € HT invoice
    const vigFd = new FormData();
    vigFd.append(
      "file",
      new File(
        [new Uint8Array(createMinimalPdfBuffer(["URSSAF OK"]))],
        "urssaf_talent_agency.pdf",
        { type: "application/pdf" }
      )
    );
    const vigRes = await postVigilance(
      formDataRequest(
        `http://localhost/api/projects/${project.id}/invoices/${inv1.id}/vigilance`,
        vigFd
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: inv1.id }) }
    );
    expect(vigRes.status).toBe(200);

    const val1Res = await postValidateInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${inv1.id}/validate`,
        "POST",
        { budgetLineId: lineId, vendorName: "Talent Agency SAS", amountHt: 3500 }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: inv1.id }) }
    );
    expect(val1Res.status).toBe(200);

    // 2nd invoice from same vendor automatically reuses cached 6-month URSSAF attestation!
    const inv2Pdf = createMinimalPdfBuffer(["FACTURE F-1500", "CP 326601", "Montant HT: 1500 EUR"]);
    const inv2Fd = new FormData();
    inv2Fd.append(
      "file",
      new File([new Uint8Array(inv2Pdf)], "326601_TalentAgency_2.pdf", {
        type: "application/pdf",
      })
    );
    inv2Fd.append("budgetLineId", lineId);
    harness.gemini.setNextInvoiceExtraction({
      prestataire: "Talent Agency SAS",
      numeroFacture: "F-1500",
      montantHT: 1500,
      tvaRate: 0,
      montantTTC: 1500,
      codeProjetDetecte: "326601",
    });
    const inv2Res = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, inv2Fd),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { invoice: inv2 } = (await inv2Res.json()) as {
      invoice: { id: string; vigilanceDriveFileId: string | null };
    };
    expect(inv2.vigilanceDriveFileId).toBeTruthy();

    // 4. Retroplanning + Krisp Meeting -> Tasks -> Secondary Calendar Cascades -> Weekly
    await postRetro(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning`, "POST", {
        phase: "Lancement",
        etape: "Map",
        tache: "Ouverture Map Brand",
        isMilestone: true,
        milestoneType: "LANCEMENT_MAP",
        startDate: "2027-03-10",
        endDate: "2027-03-10",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );

    const secret = await getOrCreateKrispWebhookSecret(harness.prisma);
    const krispRes = await postKrispWebhook(
      jsonRequest(
        "http://localhost/api/integrations/krisp/webhook",
        "POST",
        {
          id: "krisp_s1",
          projectCode: "326601",
          title: "Sync Lancement Fortnite",
          summary: "Validation des 4 talents et de la map.",
          actionItems: [{ text: "Valider thumbnail", owner: "Admin S1" }],
        },
        { "x-krisp-secret": secret }
      )
    );
    const { meeting } = (await krispRes.json()) as { meeting: { id: string } };
    await postCreateTasks(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/meetings/${meeting.id}/create-tasks`,
        "POST",
        { items: [{ index: 0, text: "Valider thumbnail" }] }
      ),
      { params: Promise.resolve({ id: project.id, meetingId: meeting.id }) }
    );

    await postCalendar(
      jsonRequest(`http://localhost/api/projects/${project.id}/calendar`, "POST", {}),
      { params: Promise.resolve({ id: project.id }) }
    );
    await postSyncCascades(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/calendar/sync-cascades`,
        "POST",
        {}
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    await postWeekly(
      jsonRequest(`http://localhost/api/projects/${project.id}/weeklys`, "POST", {}),
      { params: Promise.resolve({ id: project.id }) }
    );

    // 5. Fortnite + Influence Reporting -> Consolidation -> Slides -> [EXT.04] + Backup + Audit
    const fnXlsx = await createFortniteXlsxBuffer([
      {
        date: "2027-03-10",
        uniquePlayers: 25000,
        sessions: 60000,
        avgPlaytimeSec: 720,
        peakConcurrent: 2100,
      },
    ]);
    const fnFd = new FormData();
    fnFd.append(
      "file",
      new File([new Uint8Array(fnXlsx)], "326601_fn.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
    );
    await postFortnite(
      formDataRequest(`http://localhost/api/projects/${project.id}/reporting/fortnite`, fnFd),
      { params: Promise.resolve({ id: project.id }) }
    );

    const infFd = new FormData();
    infFd.append("talentName", "Kalut");
    infFd.append("platform", "TIKTOK");
    infFd.append(
      "file",
      new File([new Uint8Array(createMinimalPngBuffer())], "kalut.png", { type: "image/png" })
    );
    const infRes = await postInfluence(
      formDataRequest(`http://localhost/api/projects/${project.id}/reporting/influence`, infFd),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { metric } = (await infRes.json()) as { metric: { id: string } };
    await patchInfluence(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/reporting/influence/${metric.id}`,
        "PATCH",
        { views: 120000, likes: 9500, verifiedByHuman: true }
      ),
      { params: Promise.resolve({ id: project.id, metricId: metric.id }) }
    );

    const consRes = await postConsolidate(
      jsonRequest(`http://localhost/api/projects/${project.id}/reporting/consolidate`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { chartId } = (await consRes.json()) as { chartId: number };
    const slidesRes = await postGenerateSlides(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/reporting/generate-slides`,
        "POST",
        { chartId }
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { nodeId: node0063Id } = (await slidesRes.json()) as { nodeId: string };
    await patchDriveNode(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/drive/nodes/${node0063Id}`,
        "PATCH",
        {
          validationStatus: ValidationStatus.VALIDE_CLIENT,
          allowPermanentExtSync: true,
        }
      ),
      { params: Promise.resolve({ id: project.id, nodeId: node0063Id }) }
    );
    const pubRes = await postPublishExt(
      jsonRequest(`http://localhost/api/projects/${project.id}/reporting/publish-ext`, "POST", {
        confirmValidation: true,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(pubRes.status).toBe(200);

    const backupRes = await postBackup();
    expect(backupRes.status).toBe(201);
    const auditRes = await getAudit();
    expect(auditRes.status).toBe(200);

    // R4 Global Verification: Zero PROD mutations, zero sent emails, 002.1 locked
    expect(harness.google.gmailLog.messagesSentCount).toBe(0);
    expect(harness.google.gmailLog.draftsCreated.length).toBeGreaterThanOrEqual(2);
    for (const prodId of PROD_IMMUTABLE_IDS) {
      expect(
        harness.google.drive.updateCalls.some((c) => c.fileId === prodId)
      ).toBe(false);
    }
    const node0021 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId: project.id, code: "002.1" },
      include: { syncStatus: true },
    });
    expect(node0021.syncStatus?.allowPermanentExtSync).toBe(false);
  });

  it("S2: L'Intrus PROD_CREA Lifecycle with Multi-User Isolation, CP Conflict Quarantine, Exact Soldé 100% & Clean Archive", async () => {
    const pm1 = await harness.createUser({
      email: "pm1@lintrus.fr",
      name: "PM1 L'Intrus",
      role: "CHEF_DE_PROJET",
    });
    const pm2 = await harness.createUser({
      email: "pm2@lintrus.fr",
      name: "PM2 L'Intrus",
      role: "CHEF_DE_PROJET",
    });
    const viewer = await harness.createUser({
      email: "client-lead@gamersorigin.com",
      name: "Client Lead",
      role: "MEMBER",
    });
    const compta = await harness.createUser({
      email: "compta-s2@gamersorigin.com",
      name: "Compta S2",
      role: "COMPTA",
    });
    expect(compta.id).toBeTruthy();

    harness.setSessionUser(pm1);
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326602",
        client: "L'Intrus Client",
        nomJeu: "Spot Vidéo",
        category: "PROD_CREA",
        launchDate: "2027-04-15",
        seedBlankTemplates: true,
      })
    );
    expect(pRes.status).toBe(201);
    const { project } = (await pRes.json()) as { project: { id: string } };

    // Share with PM2 (EDITOR) & Client Lead (VIEWER)
    await postMember(
      jsonRequest(`http://localhost/api/projects/${project.id}/members`, "POST", {
        email: pm2.email,
        role: "EDITOR",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    await postMember(
      jsonRequest(`http://localhost/api/projects/${project.id}/members`, "POST", {
        email: viewer.email,
        role: "VIEWER",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );

    const blRes = await postBudget(
      jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "POST", {
        category: "POST-PROD",
        objet: "Étalonnage & Mix",
        expenseType: "Externe",
        saleTotalHt: 3000,
        preOpTotalHt: 1500,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { line } = (await blRes.json()) as { line: { id: string } };

    // PM1 uploads pending legitimate invoice -> invisible to PM2
    const legPdf = createMinimalPdfBuffer(["FACTURE LEG-1", "CP 326602", "Montant HT: 1500 EUR"]);
    const legFd = new FormData();
    legFd.append(
      "file",
      new File([new Uint8Array(legPdf)], "326602_Mix_Leg.pdf", {
        type: "application/pdf",
      })
    );
    legFd.append("budgetLineId", line.id);
    harness.gemini.setNextInvoiceExtraction({
      prestataire: "Mix Studio",
      numeroFacture: "LEG-1",
      montantHT: 1500,
      tvaRate: 20,
      montantTTC: 1800,
      codeProjetDetecte: "326602",
    });
    const legRes = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, legFd),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { invoice: legInv } = (await legRes.json()) as { invoice: { id: string } };

    // PM2 checks visibility -> 0 pending visible & 403 INVOICE_FORBIDDEN on preview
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
        `http://localhost/api/projects/${project.id}/invoices/${legInv.id}/email-preview`,
        "POST",
        {}
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: legInv.id }) }
    );
    expect(pm2Preview.status).toBe(403);
    expect(((await pm2Preview.json()) as { code?: string }).code).toBe(
      "INVOICE_FORBIDDEN"
    );

    // PM1 accidentally drops Cristaline 326018 invoice -> 409 CP_CONFLICT without polluting Budget
    harness.setSessionUser(pm1);
    const badPdf = createMinimalPdfBuffer(["FACTURE CRISTALINE", "CP 326018", "Montant HT: 999 EUR"]);
    const badFd = new FormData();
    badFd.append(
      "file",
      new File([new Uint8Array(badPdf)], "326018_Cristaline.pdf", {
        type: "application/pdf",
      })
    );
    harness.gemini.setNextInvoiceExtraction({
      prestataire: "Cristaline Vendor",
      numeroFacture: "CRI-1",
      montantHT: 999,
      codeProjetDetecte: "326018",
    });
    const conflictRes = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, badFd),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(conflictRes.status).toBe(409);
    expect(((await conflictRes.json()) as { code?: string }).code).toBe(
      "CP_CONFLICT"
    );

    // PM1 checks email-preview (COMPTA & PM2 included, PM1 excluded) and validates legitimate invoice
    const emailPrevRes = await postEmailPreview(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${legInv.id}/email-preview`,
        "POST",
        { vendorName: "Mix Studio", amountHt: 1500, budgetLineId: line.id }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: legInv.id }) }
    );
    const emailPrevJson = (await emailPrevRes.json()) as { cc: string[] };
    expect(emailPrevJson.cc).toContain("compta-s2@gamersorigin.com");
    expect(emailPrevJson.cc).toContain("pm2@lintrus.fr");
    expect(emailPrevJson.cc).not.toContain("pm1@lintrus.fr");

    const valRes = await postValidateInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${legInv.id}/validate`,
        "POST",
        { budgetLineId: line.id, vendorName: "Mix Studio", amountHt: 1500 }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: legInv.id }) }
    );
    expect(valRes.status).toBe(200);
    const valJson = (await valRes.json()) as {
      invoice: { tvaAmount: number; amountTtc: number };
      alerts: unknown[];
      summary: { postOpTotalHt: number };
    };
    expect(valJson.invoice.tvaAmount).toBe(0);
    expect(valJson.invoice.amountTtc).toBe(1500);
    expect(valJson.summary.postOpTotalHt).toBe(1500);
    expect(valJson.alerts).toHaveLength(0); // Exact 100% Soldé -> 0 alerts!

    // Clean archive
    const archRes = await patchArchive(
      jsonRequest(`http://localhost/api/projects/${project.id}/archive`, "PATCH", {
        archived: true,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(archRes.status).toBe(200);
    expect(
      ((await archRes.json()) as { project: { isArchived: boolean } }).project.isArchived
    ).toBe(true);
  });
});
