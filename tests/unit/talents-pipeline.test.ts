import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import type { GoogleWorkspacePort } from "@/lib/ports";
import {
  computePipelineAlerts,
  createPipelineItem,
  generateBriefDocForPipelineItem,
  listProjectPipeline,
  syncPipelineItemsOnInvoiceValidated,
  updatePipelineItem,
} from "@/lib/talents/pipeline-service";
import { recordVendorVigilance } from "@/lib/vendors/vendor-service";

describe("Module 3 — Pipeline Talents & Prod", () => {
  let projectId: string;
  let budgetLineId: string;

  beforeAll(async () => {
    const project = await prisma.project.create({
      data: {
        codeProjet: "399702",
        client: "MAAF Prévention",
        nomJeu: "Trackmania",
        isSandbox: true,
        driveInternalRootId: "root_399702",
        ficheJson: JSON.stringify({
          brief: "Campagne sécurité routière auprès des 18-25 ans sur Trackmania.",
          kpis: [{ id: "k1", label: "Vues", target: "2M", achieved: false }],
          clients: [{ id: "c1", name: "MAAF Prévention", role: "CLIENT_FINAL", websiteUrl: "" }],
        }),
      },
    });
    projectId = project.id;

    await prisma.driveNode.create({
      data: {
        projectId,
        code: "005",
        name: "05. Talents",
        driveFileId: "folder_005_399702",
        isFolder: true,
      },
    });

    const line = await prisma.budgetLine.create({
      data: {
        projectId,
        category: "INFLUENCE",
        objet: "Cachets Talents",
        preOpTotalHt: 20000,
      },
    });
    budgetLineId = line.id;
  });

  afterAll(async () => {
    await prisma.project.deleteMany({ where: { id: projectId } });
    await prisma.vendor.deleteMany({
      where: { name: { in: ["PipelineTalentTest"] } },
    });
  });

  it("computes Contract, URSSAF > 3k€, and Spark Code compliance alerts", () => {
    const alerts = computePipelineAlerts({
      stage: "PUBLIE",
      itemType: "INFLUENCE",
      contractSigned: false,
      feeHt: 6500,
      platform: "TikTok",
      sparkCode: null,
      shootDate: null,
      vigilanceStatus: "MISSING",
    });

    expect(alerts.map((a) => a.code)).toEqual([
      "CONTRACT_UNSIGNED",
      "URSSAF_REQUIRED",
      "SPARK_MISSING",
    ]);
  });

  it("creates pipeline item, generates adaptive Google Doc brief, and auto-transitions to FACTURE on invoice validation", async () => {
    const createdDocs: Array<{ title: string; parentId: string; paragraphs: string[] }> = [];
    const fakeGateway = {
      drive: {
        createFolder: async ({ name }: { name: string }) => ({
          id: `folder_${name}`,
          name,
          mimeType: "application/vnd.google-apps.folder",
        }),
      },
      docs: {
        createDocument: async (params: {
          title: string;
          parentId: string;
          paragraphs?: string[];
        }) => {
          createdDocs.push({
            title: params.title,
            parentId: params.parentId,
            paragraphs: params.paragraphs ?? [],
          });
          return {
            documentId: "brief_doc_999",
            title: params.title,
            webViewLink: "https://docs.google.com/document/d/brief_doc_999/edit",
          };
        },
      },
    } as unknown as GoogleWorkspacePort;

    const { item } = await createPipelineItem({
      prisma,
      projectId,
      gateway: fakeGateway,
      actor: "hugo@gamersorigin.com",
      input: {
        name: "PipelineTalentTest",
        itemType: "INFLUENCE",
        platform: "TikTok",
        deliverable: "1 TikTok + 2 Stories",
        feeHt: 5000,
        budgetLineId,
        shootDate: "2026-12-20",
        publishDate: "2026-12-24",
      },
    });

    expect(item.stage).toBe("BRIEF");
    expect(item.alerts.some((a) => a.code === "URSSAF_REQUIRED")).toBe(true);

    // Recording valid URSSAF clears the URSSAF alert live
    await recordVendorVigilance(prisma, {
      vendorName: "PipelineTalentTest",
      driveFileId: "urssaf_ok_1",
      filename: "urssaf.pdf",
    });

    // Generate 1-click adaptive Brief Google Doc
    const brief = await generateBriefDocForPipelineItem({
      prisma,
      gateway: fakeGateway,
      projectId,
      itemId: item.id,
      actor: "hugo@gamersorigin.com",
    });
    expect(brief.kind).toBe("INFLUENCE");
    expect(brief.briefDocId).toBe("brief_doc_999");
    expect(createdDocs[0].paragraphs.join("\n")).toContain("#CollaborationCommerciale");
    expect(createdDocs[0].paragraphs.join("\n")).toContain("MAAF Prévention");

    // Advance stage manually to PUBLIE
    const updated = await updatePipelineItem({
      prisma,
      projectId,
      itemId: item.id,
      actor: "hugo@gamersorigin.com",
      input: { stage: "PUBLIE", sparkCode: "#SPK-123" },
    });
    expect(updated.stage).toBe("PUBLIE");
    expect(updated.contractSigned).toBe(true);
    expect(updated.alerts).toHaveLength(0);

    // Simulate invoice validation hook -> auto-moves to FACTURE
    const fakeInv = await prisma.invoice.create({
      data: {
        projectId,
        budgetLineId,
        originalFilename: "facture.pdf",
        vendorName: "PipelineTalentTest",
        invoiceNumber: "1",
        amountHt: 5000,
        amountTtc: 5000,
        tvaAmount: 0,
        status: "VALIDATED",
      },
    });

    const synced = await syncPipelineItemsOnInvoiceValidated(prisma, {
      projectId,
      invoiceId: fakeInv.id,
      budgetLineId,
      vendorName: "PipelineTalentTest",
    });
    expect(synced).toBe(1);

    const summary = await listProjectPipeline(prisma, projectId);
    expect(summary.items[0].stage).toBe("FACTURE");
    expect(summary.items[0].invoiceId).toBe(fakeInv.id);
    expect(summary.kpis.invoicedCount).toBe(1);
    expect(summary.kpis.progressPct).toBe(100);
  });
});
