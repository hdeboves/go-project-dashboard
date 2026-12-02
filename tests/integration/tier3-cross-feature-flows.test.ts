import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ValidationStatus } from "@/lib/drive/sync-policy";
import { getOrCreateKrispWebhookSecret } from "@/lib/krisp/krisp-service";
import {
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

import { POST as postKrispWebhook } from "@/app/api/integrations/krisp/webhook/route";
import { POST as postProject } from "@/app/api/projects/route";
import { POST as postBudget, GET as getBudget } from "@/app/api/projects/[id]/budget/route";
import { POST as postCalendar } from "@/app/api/projects/[id]/calendar/route";
import { POST as postSyncCascades } from "@/app/api/projects/[id]/calendar/sync-cascades/route";
import { POST as postDrive } from "@/app/api/projects/[id]/drive/route";
import { PATCH as patchDriveNode } from "@/app/api/projects/[id]/drive/nodes/[nodeId]/route";
import { POST as postSyncExt } from "@/app/api/projects/[id]/drive/sync-ext/route";
import { PATCH as patchFiche } from "@/app/api/projects/[id]/fiche/route";
import { POST as postInvoice } from "@/app/api/projects/[id]/invoices/route";
import { POST as postEmailPreview } from "@/app/api/projects/[id]/invoices/[invoiceId]/email-preview/route";
import { POST as postValidateInvoice } from "@/app/api/projects/[id]/invoices/[invoiceId]/validate/route";
import { POST as postCreateTasks } from "@/app/api/projects/[id]/meetings/[meetingId]/create-tasks/route";
import { PATCH as patchMember, POST as postMember } from "@/app/api/projects/[id]/members/route";
import { POST as postQuotes } from "@/app/api/projects/[id]/quotes/route";
import { POST as postExtractQuote } from "@/app/api/projects/[id]/quotes/extract/route";
import { POST as postConsolidate } from "@/app/api/projects/[id]/reporting/consolidate/route";
import { POST as postFortnite } from "@/app/api/projects/[id]/reporting/fortnite/route";
import { POST as postGenerateSlides } from "@/app/api/projects/[id]/reporting/generate-slides/route";
import { POST as postInfluence } from "@/app/api/projects/[id]/reporting/influence/route";
import { PATCH as patchInfluence } from "@/app/api/projects/[id]/reporting/influence/[metricId]/route";
import { POST as postPublishExt } from "@/app/api/projects/[id]/reporting/publish-ext/route";
import { POST as postVerbatims } from "@/app/api/projects/[id]/reporting/verbatims/route";
import { POST as postRetro } from "@/app/api/projects/[id]/retroplanning/route";
import { POST as postExportOnce } from "@/app/api/projects/[id]/retroplanning/export-once/route";
import { POST as postExportSheet } from "@/app/api/projects/[id]/retroplanning/export-sheet/route";
import { GET as getWeeklys, POST as postWeekly } from "@/app/api/projects/[id]/weeklys/route";

describe("Tier 3 — Cross-Feature Pairwise Journeys (C1–C5)", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    harness.teardown();
  });

  it("C1: Cockpit -> Quote OCR -> 100% HT Partial (90% Warning) -> Final Invoice (Soldé 100%, 0 alerts, FNP cleared)", async () => {
    const pm = await harness.createUser({
      email: "c1-pm@gamersorigin.com",
      name: "Alice PM",
      role: "CHEF_DE_PROJET",
    });
    const compta = await harness.createUser({
      email: "compta@gamersorigin.com",
      name: "Compta GO",
      role: "COMPTA",
    });
    expect(compta.id).toBeTruthy();
    harness.setSessionUser(pm);

    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326501",
        client: "Pairwise C1",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };
    await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );

    const blRes = await postBudget(
      jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "POST", {
        category: "PRODUCTION",
        objet: "Développement Créatif",
        expenseType: "Externe",
        saleTotalHt: 8000,
        preOpTotalHt: 4000,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { line } = (await blRes.json()) as { line: { id: string } };

    // Extract + create ACCEPTE Quote (4000 € HT)
    const qPdf = createMinimalPdfBuffer(["DEVIS DEV-4000", "CP 326501", "Total HT: 4000 EUR"]);
    const qExtractFd = new FormData();
    qExtractFd.append(
      "file",
      new File([new Uint8Array(qPdf)], "326501_Devis_Studio.pdf", {
        type: "application/pdf",
      })
    );
    harness.gemini.setNextInvoiceExtraction({
      prestataire: "Studio Créa",
      numeroFacture: "DEV-4000",
      montantHT: 4000,
      tvaRate: 20,
      montantTTC: 4800,
      codeProjetDetecte: "326501",
    });
    const qExtractRes = await postExtractQuote(
      formDataRequest(`http://localhost/api/projects/${project.id}/quotes/extract`, qExtractFd),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(qExtractRes.status).toBe(200);

    const qCreateRes = await postQuotes(
      jsonRequest(`http://localhost/api/projects/${project.id}/quotes`, "POST", {
        quoteNumber: "1",
        vendorName: "Studio Créa",
        amountHt: 4000,
        status: "ACCEPTE",
        budgetLineId: line.id,
        issueDate: new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10),
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(qCreateRes.status).toBe(201);
    const { quote } = (await qCreateRes.json()) as { quote: { id: string } };

    // Budget should show committedTotalHt = 4000 and FNP alert (>14d old with 4000 remaining)
    const budgetBefore = (await (
      await getBudget(jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "GET"), {
        params: Promise.resolve({ id: project.id }),
      })
    ).json()) as {
      summary: { committedTotalHt: number };
      fnpAlerts: Array<{ quoteId: string; remainingHt: number }>;
    };
    expect(budgetBefore.summary.committedTotalHt).toBe(4000);
    expect(budgetBefore.fnpAlerts.some((f) => f.quoteId === quote.id)).toBe(true);

    // Partial invoice: 3600 € HT (90% of 4000 €) -> WARNING 90%, remaining FNP = 400 €
    const inv1Pdf = createMinimalPdfBuffer(["FACTURE F-1", "CP 326501", "Montant HT: 3600 EUR"]);
    const inv1Fd = new FormData();
    inv1Fd.append(
      "file",
      new File([new Uint8Array(inv1Pdf)], "326501_Studio_F1.pdf", { type: "application/pdf" })
    );
    inv1Fd.append("budgetLineId", line.id);
    harness.gemini.setNextInvoiceExtraction({
      prestataire: "Studio Créa",
      numeroFacture: "F-1",
      montantHT: 3600,
      tvaRate: 20,
      montantTTC: 4320,
      codeProjetDetecte: "326501",
    });
    const inv1Res = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, inv1Fd),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { invoice: inv1 } = (await inv1Res.json()) as { invoice: { id: string } };

    // Email preview includes COMPTA and excludes sender (Alice PM)
    const previewRes = await postEmailPreview(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${inv1.id}/email-preview`,
        "POST",
        { vendorName: "Studio Créa", amountHt: 3600, budgetLineId: line.id }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: inv1.id }) }
    );
    const previewJson = (await previewRes.json()) as { cc: string[] };
    expect(previewJson.cc).toContain("compta@gamersorigin.com");
    expect(previewJson.cc).not.toContain("c1-pm@gamersorigin.com");

    const val1Res = await postValidateInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${inv1.id}/validate`,
        "POST",
        {
          budgetLineId: line.id,
          quoteId: quote.id,
          vendorName: "Studio Créa",
          amountHt: 3600,
        }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: inv1.id }) }
    );
    expect(val1Res.status).toBe(200);
    const val1Json = (await val1Res.json()) as {
      invoice: { renamedFilename: string; tvaAmount: number; amountTtc: number };
      alerts: Array<{ level: string; thresholdPct: number }>;
      pennylaneDraft: { sent: boolean };
    };
    expect(val1Json.invoice.renamedFilename).toMatch(/^1_326501_Studio/);
    expect(val1Json.invoice.tvaAmount).toBe(0);
    expect(val1Json.invoice.amountTtc).toBe(3600);
    expect(val1Json.pennylaneDraft.sent).toBe(false);
    expect(val1Json.alerts[0]).toMatchObject({ level: "WARNING", thresholdPct: 90 });

    // Final invoice: 400 € HT -> hits exact 100.00% (4000 / 4000), ZERO alerts, FNP cleared!
    const inv2Pdf = createMinimalPdfBuffer(["FACTURE F-2", "CP 326501", "Montant HT: 400 EUR"]);
    const inv2Fd = new FormData();
    inv2Fd.append(
      "file",
      new File([new Uint8Array(inv2Pdf)], "326501_Studio_F2.pdf", { type: "application/pdf" })
    );
    inv2Fd.append("budgetLineId", line.id);
    harness.gemini.setNextInvoiceExtraction({
      prestataire: "Studio Créa",
      numeroFacture: "F-2",
      montantHT: 400,
      tvaRate: 0,
      montantTTC: 400,
      codeProjetDetecte: "326501",
    });
    const inv2Res = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${project.id}/invoices`, inv2Fd),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { invoice: inv2 } = (await inv2Res.json()) as { invoice: { id: string } };

    const val2Res = await postValidateInvoice(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/invoices/${inv2.id}/validate`,
        "POST",
        {
          budgetLineId: line.id,
          quoteId: quote.id,
          vendorName: "Studio Créa",
          amountHt: 400,
        }
      ),
      { params: Promise.resolve({ id: project.id, invoiceId: inv2.id }) }
    );
    expect(val2Res.status).toBe(200);
    const val2Json = (await val2Res.json()) as {
      alerts: unknown[];
      summary: { postOpTotalHt: number };
    };
    expect(val2Json.summary.postOpTotalHt).toBe(4000);
    expect(val2Json.alerts).toHaveLength(0); // Soldé 100 % -> zero alerts!

    const budgetAfter = (await (
      await getBudget(jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "GET"), {
        params: Promise.resolve({ id: project.id }),
      })
    ).json()) as { fnpAlerts: unknown[] };
    expect(budgetAfter.fnpAlerts).toHaveLength(0);
  });

  it("C2: Retroplanning (002.1 Lock) -> Date Shift -> Secondary Calendar Cascades -> Weeklys -> HTML Gmail Draft", async () => {
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326502",
        client: "Pairwise C2",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };
    await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );

    const tDone = await postRetro(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning`, "POST", {
        phase: "Cadrage",
        etape: "Kickoff",
        tache: "Brief validé",
        status: "TERMINE",
        startDate: "2027-01-04",
        endDate: "2027-01-05",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(tDone.status).toBe(201);

    const tMile = await postRetro(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning`, "POST", {
        phase: "Activation",
        etape: "Influence",
        tache: "Sortie Vidéos Talents",
        status: "EN_COURS",
        isMilestone: true,
        milestoneType: "INFLUENCE",
        startDate: "2027-01-12",
        endDate: "2027-01-15",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { task: milestone } = (await tMile.json()) as { task: { id: string } };

    // Shift dates skipping TERMINE
    const shiftRes = await postRetro(
      jsonRequest(`http://localhost/api/projects/${project.id}/retroplanning`, "POST", {
        action: "SHIFT_DATES",
        retroFromLaunchDate: "2027-03-07", // Sunday -> shifts to Friday 2027-03-05
        excludeDone: true,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(shiftRes.status).toBe(200);

    // Secondary Calendar + J-X cascades
    await postCalendar(
      jsonRequest(`http://localhost/api/projects/${project.id}/calendar`, "POST", {}),
      { params: Promise.resolve({ id: project.id }) }
    );
    const cascRes = await postSyncCascades(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/calendar/sync-cascades`,
        "POST",
        { retroTaskId: milestone.id }
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(cascRes.status).toBe(200);

    // Export Sheet -> 002.1 permanent sync blocked -> export-once succeeds
    await postExportSheet(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/retroplanning/export-sheet`,
        "POST"
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    const node0021 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId: project.id, code: "002.1" },
    });
    const lockRes = await patchDriveNode(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/drive/nodes/${node0021.id}`,
        "PATCH",
        { allowPermanentExtSync: true }
      ),
      { params: Promise.resolve({ id: project.id, nodeId: node0021.id }) }
    );
    expect(lockRes.status).toBe(403);

    const exportOnceRes = await postExportOnce(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/retroplanning/export-once`,
        "POST",
        { explicitManualExportConfirm: true }
      ),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(exportOnceRes.status).toBe(200);

    // Weekly generation -> draft created, never sent
    const weeklyRes = await postWeekly(
      jsonRequest(`http://localhost/api/projects/${project.id}/weeklys`, "POST", {
        nextStepsClient: ["Validation finale"],
        nextStepsGo: ["Suivi J-10"],
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(weeklyRes.status).toBe(201);
    expect(harness.google.gmailLog.messagesSentCount).toBe(0);
  });

  it("C3: Krisp Webhook -> MeetingNote (002.3) -> RetroTasks -> Weeklys Preview & Generation", async () => {
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326503",
        client: "Pairwise C3",
        nomJeu: "Valorant",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };
    await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );

    const secret = await getOrCreateKrispWebhookSecret(harness.prisma);
    const kRes = await postKrispWebhook(
      jsonRequest(
        "http://localhost/api/integrations/krisp/webhook",
        "POST",
        {
          id: "krisp_c3",
          projectCode: "326503",
          title: "Point Client S1",
          summary: "Validation des assets et suivi retroplanning.",
          keyDecisions: ["OK sur DA"],
          actionItems: [
            { text: "Publier teaser", owner: "Équipe", dueDate: "2027-02-05" },
          ],
        },
        { "x-krisp-secret": secret }
      )
    );
    expect(kRes.status).toBe(201);
    const { meeting } = (await kRes.json()) as { meeting: { id: string } };

    const convRes = await postCreateTasks(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/meetings/${meeting.id}/create-tasks`,
        "POST",
        { items: [{ index: 0, text: "Publier teaser", owner: "Équipe" }] }
      ),
      { params: Promise.resolve({ id: project.id, meetingId: meeting.id }) }
    );
    expect(convRes.status).toBe(201);

    const previewRes = await getWeeklys(
      jsonRequest(`http://localhost/api/projects/${project.id}/weeklys?preview=1`, "GET"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(previewRes.status).toBe(200);
    const previewJson = (await previewRes.json()) as {
      preview: { krispHighlights?: unknown[]; recentMeetings?: unknown[] };
    };
    expect(previewJson.preview).toBeTruthy();

    const wRes = await postWeekly(
      jsonRequest(`http://localhost/api/projects/${project.id}/weeklys`, "POST", {}),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(wRes.status).toBe(201);
  });

  it("C4: Portfolio Wizard -> Share RBAC -> Fiche Projet -> Clone Isolation -> Selective [EXT] Sync", async () => {
    const owner = await harness.createUser({
      email: "c4-owner@gamersorigin.com",
      role: "CHEF_DE_PROJET",
    });
    const guest = await harness.createUser({
      email: "c4-guest@lintrus.fr",
      role: "MEMBER",
    });
    harness.setSessionUser(owner);

    const pARes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326504",
        client: "Pairwise C4",
        nomJeu: "Alpha",
        kickoffDate: "2027-01-12",
        seedBlankTemplates: true,
      })
    );
    const { project: projA } = (await pARes.json()) as { project: { id: string } };
    await postDrive(
      jsonRequest(`http://localhost/api/projects/${projA.id}/drive`, "POST"),
      { params: Promise.resolve({ id: projA.id }) }
    );

    await patchFiche(
      jsonRequest(`http://localhost/api/projects/${projA.id}/fiche`, "PATCH", {
        clients: [{ id: "c1", name: "Pairwise C4", role: "CLIENT_FINAL", websiteUrl: "" }],
        kpis: [{ id: "k1", label: "Reach", target: "500K" }],
        deliverables: [],
        notes: "Validé",
      }),
      { params: Promise.resolve({ id: projA.id }) }
    );

    await postMember(
      jsonRequest(`http://localhost/api/projects/${projA.id}/members`, "POST", {
        email: guest.email,
        role: "VIEWER",
      }),
      { params: Promise.resolve({ id: projA.id }) }
    );
    harness.setSessionUser(guest);
    const blockedEdit = await patchFiche(
      jsonRequest(`http://localhost/api/projects/${projA.id}/fiche`, "PATCH", {
        clients: [{ id: "c1", name: "Hacked", role: "CLIENT_FINAL", websiteUrl: "" }],
        kpis: [],
        deliverables: [],
        notes: "",
      }),
      { params: Promise.resolve({ id: projA.id }) }
    );
    expect(blockedEdit.status).toBe(403);

    harness.setSessionUser(owner);
    await patchMember(
      jsonRequest(`http://localhost/api/projects/${projA.id}/members`, "PATCH", {
        userId: guest.id,
        role: "EDITOR",
      }),
      { params: Promise.resolve({ id: projA.id }) }
    );

    // Clone A -> B with clean budget & zero Drive pollution
    const pBRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326505",
        client: "Pairwise C4",
        nomJeu: "Beta",
        cloneFromProjectId: projA.id,
      })
    );
    const { project: projB } = (await pBRes.json()) as { project: { id: string } };
    expect(await harness.prisma.driveNode.count({ where: { projectId: projB.id } })).toBe(
      0
    );

    // Sync VALIDE_CLIENT 004.4 asset in projA -> EXT.03.3
    const folder0044 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId: projA.id, code: "004.4" },
    });
    const f = await harness.google.drive.createFile({
      name: "Logo_Final.png",
      parentId: folder0044.driveFileId!,
      mimeType: "image/png",
      body: Buffer.from("png"),
    });
    const n = await harness.prisma.driveNode.create({
      data: {
        projectId: projA.id,
        code: "004.4.logo",
        name: "Logo_Final.png",
        driveFileId: f.id,
        parentNodeId: folder0044.id,
        isFolder: false,
        mimeType: "image/png",
        isExtEligible: true,
      },
    });
    await patchDriveNode(
      jsonRequest(
        `http://localhost/api/projects/${projA.id}/drive/nodes/${n.id}`,
        "PATCH",
        {
          validationStatus: ValidationStatus.VALIDE_CLIENT,
          allowPermanentExtSync: true,
        }
      ),
      { params: Promise.resolve({ id: projA.id, nodeId: n.id }) }
    );
    const syncRes = await postSyncExt(
      jsonRequest(`http://localhost/api/projects/${projA.id}/drive/sync-ext`, "POST", {}),
      { params: Promise.resolve({ id: projA.id }) }
    );
    expect(syncRes.status).toBe(200);
    expect(((await syncRes.json()) as { syncedCount: number }).syncedCount).toBe(1);
  });

  it("C5: Reporting Fortnite + Influence OCR (verified gate) + Verbatims -> Consolidation (006.2) -> Slides (006.3) -> [EXT.04]", async () => {
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326506",
        client: "Pairwise C5",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };
    await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );

    const fnXlsx = await createFortniteXlsxBuffer([
      {
        date: "2027-02-01",
        uniquePlayers: 9000,
        sessions: 18000,
        avgPlaytimeSec: 420,
        peakConcurrent: 700,
      },
    ]);
    const fnFd = new FormData();
    fnFd.append(
      "file",
      new File([new Uint8Array(fnXlsx)], "326506_fn.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
    );
    await postFortnite(
      formDataRequest(`http://localhost/api/projects/${project.id}/reporting/fortnite`, fnFd),
      { params: Promise.resolve({ id: project.id }) }
    );

    const infFd = new FormData();
    infFd.append("talentName", "Allyson");
    infFd.append("platform", "YOUTUBE_SHORTS");
    infFd.append(
      "file",
      new File([new Uint8Array(createMinimalPngBuffer())], "allyson.png", { type: "image/png" })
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
        { views: 80000, likes: 6000, verifiedByHuman: true }
      ),
      { params: Promise.resolve({ id: project.id, metricId: metric.id }) }
    );

    await postVerbatims(
      jsonRequest(`http://localhost/api/projects/${project.id}/reporting/verbatims`, "POST", {
        authorHandle: "@viewer",
        platform: "YOUTUBE_SHORTS",
        quote: "Super map !",
        selectedForSlides: true,
      }),
      { params: Promise.resolve({ id: project.id }) }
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
    const { nodeId } = (await slidesRes.json()) as { nodeId: string };

    await patchDriveNode(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/drive/nodes/${nodeId}`,
        "PATCH",
        {
          validationStatus: ValidationStatus.VALIDE_CLIENT,
          allowPermanentExtSync: true,
        }
      ),
      { params: Promise.resolve({ id: project.id, nodeId }) }
    );

    const pubRes = await postPublishExt(
      jsonRequest(`http://localhost/api/projects/${project.id}/reporting/publish-ext`, "POST", {
        confirmValidation: true,
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as { destinationFolderCode: string };
    expect(pubJson.destinationFolderCode).toBe("EXT.04");
  });
});
