import type { PrismaClient, TalentPipelineItem, Vendor } from "@prisma/client";
import { provisionTalentFolders } from "@/lib/drive/tree-service";
import { AppHttpError } from "@/lib/errors";
import type { GoogleWorkspacePort } from "@/lib/ports";
import { parseProjectFiche } from "@/lib/projects/fiche";
import {
  computeVigilanceStatus,
  normalizeVendorKey,
  type VigilanceStatus,
} from "@/lib/vendors/vendor-service";

export const PIPELINE_STAGES = [
  "BRIEF",
  "CONTRAT",
  "TOURNAGE",
  "VALIDATION",
  "PUBLIE",
  "SPARK",
  "FACTURE",
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const PIPELINE_STAGE_META: Record<
  PipelineStage,
  { index: number; label: string; shortLabel: string }
> = {
  BRIEF: { index: 0, label: "Brief", shortLabel: "Brief" },
  CONTRAT: { index: 1, label: "Contrat signé", shortLabel: "Contrat" },
  TOURNAGE: { index: 2, label: "Tournage / Prod", shortLabel: "Prod" },
  VALIDATION: { index: 3, label: "Validé Créa/Client", shortLabel: "Validé" },
  PUBLIE: { index: 4, label: "Publié / Livré", shortLabel: "Publié" },
  SPARK: { index: 5, label: "Spark / Assets", shortLabel: "Spark" },
  FACTURE: { index: 6, label: "Facturé HT", shortLabel: "Facturé" },
};

export const PIPELINE_ITEM_TYPES = ["INFLUENCE", "PRESTA"] as const;
export type PipelineItemType = (typeof PIPELINE_ITEM_TYPES)[number];

export type BriefKind = "INFLUENCE" | "EVENT" | "PRESTA";

export interface PipelineAlert {
  code: "CONTRACT_UNSIGNED" | "URSSAF_REQUIRED" | "SPARK_MISSING";
  tone: "danger" | "warning";
  label: string;
}

export interface SerializedPipelineItem {
  id: string;
  projectId: string;
  vendorId: string | null;
  name: string;
  itemType: PipelineItemType;
  agency: string | null;
  platform: string | null;
  deliverable: string;
  stage: PipelineStage;
  stageIndex: number;
  sortOrder: number;
  shootDate: string | null;
  publishDate: string | null;
  feeHt: number;
  contractSigned: boolean;
  sparkCode: string | null;
  contentUrl: string | null;
  budgetLineId: string | null;
  budgetLineLabel: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  driveFolderId: string | null;
  driveFolderUrl: string | null;
  briefDocId: string | null;
  briefDocUrl: string | null;
  notes: string | null;
  vigilanceStatus: VigilanceStatus;
  vigilanceValidUntil: string | null;
  alerts: PipelineAlert[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectPipelineSummary {
  items: SerializedPipelineItem[];
  kpis: {
    totalCount: number;
    progressPct: number;
    publishedCount: number;
    invoicedCount: number;
    totalFeeHt: number;
    alertsCount: number;
  };
}

export function normalizePipelineStage(
  raw: string | null | undefined
): PipelineStage {
  const upper = (raw ?? "").trim().toUpperCase();
  if ((PIPELINE_STAGES as readonly string[]).includes(upper)) {
    return upper as PipelineStage;
  }
  return "BRIEF";
}

export function normalizePipelineItemType(
  raw: string | null | undefined
): PipelineItemType {
  const upper = (raw ?? "").trim().toUpperCase();
  return upper === "PRESTA" || upper === "UEFN" ? "PRESTA" : "INFLUENCE";
}

export function computePipelineAlerts(params: {
  stage: PipelineStage;
  itemType: PipelineItemType;
  contractSigned: boolean;
  feeHt: number;
  platform: string | null;
  sparkCode: string | null;
  shootDate: string | null;
  vigilanceStatus: VigilanceStatus;
  nowMs?: number;
}): PipelineAlert[] {
  const alerts: PipelineAlert[] = [];
  const stageIdx = PIPELINE_STAGE_META[params.stage].index;
  const nowMs = params.nowMs ?? Date.now();

  let shootSoon = false;
  if (params.shootDate && /^\d{4}-\d{2}-\d{2}$/.test(params.shootDate)) {
    const shootMs = Date.parse(`${params.shootDate}T00:00:00Z`);
    if (!Number.isNaN(shootMs)) {
      const diffDays = (shootMs - nowMs) / 86_400_000;
      if (diffDays <= 7) shootSoon = true;
    }
  }

  if (!params.contractSigned && (stageIdx >= 1 || shootSoon)) {
    alerts.push({
      code: "CONTRACT_UNSIGNED",
      tone: "danger",
      label: shootSoon
        ? "Contrat non signé (tournage imminent)"
        : "Contrat non signé",
    });
  }

  if (params.feeHt > 3000 && params.vigilanceStatus !== "VALID") {
    alerts.push({
      code: "URSSAF_REQUIRED",
      tone: params.vigilanceStatus === "EXPIRING_SOON" ? "warning" : "danger",
      label:
        params.vigilanceStatus === "EXPIRED"
          ? "URSSAF > 3 000 € expirée"
          : params.vigilanceStatus === "EXPIRING_SOON"
            ? "URSSAF > 3 000 € expire bientôt"
            : "URSSAF > 3 000 € manquante",
    });
  }

  const isSocial = /tiktok|youtube|instagram|ig|shorts|reels/i.test(
    params.platform ?? ""
  );
  if (
    params.itemType === "INFLUENCE" &&
    stageIdx >= 4 &&
    isSocial &&
    !params.sparkCode?.trim()
  ) {
    alerts.push({
      code: "SPARK_MISSING",
      tone: "warning",
      label: "Spark Code manquant",
    });
  }

  return alerts;
}

type PipelineRowWithRelations = TalentPipelineItem & {
  vendor: Vendor | null;
  budgetLine: { id: string; category: string; objet: string } | null;
  invoice: { id: string; invoiceNumber: string | null; status: string } | null;
};

function serializePipelineItem(
  row: PipelineRowWithRelations,
  vendorByKey: Map<string, Vendor>,
  nowMs = Date.now()
): SerializedPipelineItem {
  const stage = normalizePipelineStage(row.stage);
  const itemType = normalizePipelineItemType(row.itemType);
  const matchedVendor =
    row.vendor ?? vendorByKey.get(normalizeVendorKey(row.name)) ?? null;
  const vigilanceStatus = computeVigilanceStatus(
    matchedVendor?.vigilanceExpiresAt,
    nowMs
  );

  const alerts = computePipelineAlerts({
    stage,
    itemType,
    contractSigned: row.contractSigned,
    feeHt: row.feeHt,
    platform: row.platform,
    sparkCode: row.sparkCode,
    shootDate: row.shootDate,
    vigilanceStatus,
    nowMs,
  });

  return {
    id: row.id,
    projectId: row.projectId,
    vendorId: row.vendorId ?? matchedVendor?.id ?? null,
    name: row.name,
    itemType,
    agency: row.agency ?? matchedVendor?.agency ?? null,
    platform: row.platform ?? null,
    deliverable: row.deliverable,
    stage,
    stageIndex: PIPELINE_STAGE_META[stage].index,
    sortOrder: row.sortOrder,
    shootDate: row.shootDate ?? null,
    publishDate: row.publishDate ?? null,
    feeHt: row.feeHt,
    contractSigned: row.contractSigned,
    sparkCode: row.sparkCode ?? null,
    contentUrl: row.contentUrl ?? null,
    budgetLineId: row.budgetLineId ?? null,
    budgetLineLabel: row.budgetLine
      ? `${row.budgetLine.category} · ${row.budgetLine.objet}`
      : null,
    invoiceId: row.invoiceId ?? null,
    invoiceNumber: row.invoice?.invoiceNumber ?? null,
    driveFolderId: row.driveFolderId ?? null,
    driveFolderUrl: row.driveFolderId
      ? `https://drive.google.com/drive/folders/${row.driveFolderId}`
      : null,
    briefDocId: row.briefDocId ?? null,
    briefDocUrl:
      row.briefDocUrl ??
      (row.briefDocId
        ? `https://docs.google.com/document/d/${row.briefDocId}/edit`
        : null),
    notes: row.notes ?? null,
    vigilanceStatus,
    vigilanceValidUntil: matchedVendor?.vigilanceExpiresAt?.toISOString() ?? null,
    alerts,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listProjectPipeline(
  prisma: PrismaClient,
  projectId: string
): Promise<ProjectPipelineSummary> {
  const [rows, vendors] = await Promise.all([
    prisma.talentPipelineItem.findMany({
      where: { projectId },
      include: {
        vendor: true,
        budgetLine: { select: { id: true, category: true, objet: true } },
        invoice: { select: { id: true, invoiceNumber: true, status: true } },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    }),
    prisma.vendor.findMany(),
  ]);

  const vendorByKey = new Map(vendors.map((v) => [v.normalizedName, v]));
  const nowMs = Date.now();
  const items = rows.map((r) => serializePipelineItem(r, vendorByKey, nowMs));

  const totalCount = items.length;
  const maxStageIndex = PIPELINE_STAGES.length - 1;
  const sumStage = items.reduce((acc, i) => acc + i.stageIndex, 0);
  const progressPct =
    totalCount > 0 ? Math.round((sumStage / (totalCount * maxStageIndex)) * 100) : 0;

  return {
    items,
    kpis: {
      totalCount,
      progressPct,
      publishedCount: items.filter((i) => i.stageIndex >= 4).length,
      invoicedCount: items.filter((i) => i.stage === "FACTURE").length,
      totalFeeHt: Math.round(items.reduce((acc, i) => acc + i.feeHt, 0) * 100) / 100,
      alertsCount: items.reduce((acc, i) => acc + i.alerts.length, 0),
    },
  };
}

export interface CreatePipelineItemInput {
  name: string;
  vendorId?: string | null;
  itemType?: PipelineItemType;
  agency?: string | null;
  platform?: string | null;
  deliverable?: string;
  stage?: PipelineStage;
  shootDate?: string | null;
  publishDate?: string | null;
  feeHt?: number;
  contractSigned?: boolean;
  sparkCode?: string | null;
  contentUrl?: string | null;
  budgetLineId?: string | null;
  notes?: string | null;
  provisionDriveFolder?: boolean;
}

export async function createPipelineItem(params: {
  prisma: PrismaClient;
  projectId: string;
  gateway?: GoogleWorkspacePort | null;
  input: CreatePipelineItemInput;
  actor: string;
}): Promise<{
  item: SerializedPipelineItem;
  driveWarning: string | null;
}> {
  const { prisma, projectId, gateway, input, actor } = params;
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new AppHttpError(
      400,
      "PIPELINE_NAME_REQUIRED",
      "Le nom du talent ou prestataire est obligatoire."
    );
  }

  let vendor: Vendor | null = null;
  if (input.vendorId) {
    vendor = await prisma.vendor.findUnique({ where: { id: input.vendorId } });
  }
  if (!vendor) {
    const key = normalizeVendorKey(cleanName);
    if (key.length >= 2) {
      vendor = await prisma.vendor.findUnique({ where: { normalizedName: key } });
    }
  }

  const itemType = normalizePipelineItemType(
    input.itemType ??
      (vendor?.contactType === "INFLUENCE" ? "INFLUENCE" : vendor ? "PRESTA" : "INFLUENCE")
  );
  const stage = normalizePipelineStage(input.stage);
  const stageIdx = PIPELINE_STAGE_META[stage].index;
  const contractSigned =
    input.contractSigned !== undefined ? input.contractSigned : stageIdx >= 2;

  if (input.budgetLineId) {
    const line = await prisma.budgetLine.findFirst({
      where: { id: input.budgetLineId, projectId },
      select: { id: true },
    });
    if (!line) {
      throw new AppHttpError(
        400,
        "BUDGET_LINE_NOT_FOUND",
        "Le poste budgétaire sélectionné n'appartient pas à ce projet."
      );
    }
  }

  let driveFolderId: string | null = null;
  let driveWarning: string | null = null;

  if (
    input.provisionDriveFolder !== false &&
    itemType === "INFLUENCE" &&
    gateway?.drive
  ) {
    try {
      const provisioned = await provisionTalentFolders(
        prisma,
        gateway.drive,
        projectId,
        cleanName
      );
      const talentNode = await prisma.driveNode.findFirst({
        where: {
          projectId,
          code: `005.${provisioned.slug}`,
        },
        select: { driveFileId: true },
      });
      driveFolderId = talentNode?.driveFileId ?? null;
    } catch (err) {
      driveWarning =
        err instanceof Error
          ? err.message
          : "Dossier Drive 05. Talents non provisionné (Google Drive non connecté).";
    }
  }

  const created = await prisma.talentPipelineItem.create({
    data: {
      projectId,
      vendorId: vendor?.id ?? null,
      name: cleanName,
      itemType,
      agency: input.agency?.trim() || vendor?.agency || null,
      platform:
        input.platform?.trim() ||
        (itemType === "PRESTA" ? "Production / UEFN" : "YouTube"),
      deliverable: input.deliverable?.trim() || "Livrable à préciser",
      stage,
      shootDate: input.shootDate?.trim() || null,
      publishDate: input.publishDate?.trim() || null,
      feeHt:
        typeof input.feeHt === "number" && Number.isFinite(input.feeHt) && input.feeHt >= 0
          ? Math.round(input.feeHt * 100) / 100
          : 0,
      contractSigned,
      sparkCode: input.sparkCode?.trim() || null,
      contentUrl: input.contentUrl?.trim() || null,
      budgetLineId: input.budgetLineId || null,
      driveFolderId,
      notes: input.notes?.trim() || null,
    },
    include: {
      vendor: true,
      budgetLine: { select: { id: true, category: true, objet: true } },
      invoice: { select: { id: true, invoiceNumber: true, status: true } },
    },
  });

  await prisma.auditLog.create({
    data: {
      projectId,
      actor,
      action: "PIPELINE_ITEM_CREATED",
      targetType: "TALENT_PIPELINE",
      targetId: created.id,
      detailsJson: JSON.stringify({
        name: created.name,
        itemType: created.itemType,
        stage: created.stage,
        feeHt: created.feeHt,
      }),
    },
  });

  const vendorMap = new Map<string, Vendor>();
  if (vendor) vendorMap.set(vendor.normalizedName, vendor);
  return {
    item: serializePipelineItem(created, vendorMap),
    driveWarning,
  };
}

export async function updatePipelineItem(params: {
  prisma: PrismaClient;
  projectId: string;
  itemId: string;
  input: Partial<CreatePipelineItemInput> & { invoiceId?: string | null };
  actor: string;
}): Promise<SerializedPipelineItem> {
  const { prisma, projectId, itemId, input, actor } = params;
  const existing = await prisma.talentPipelineItem.findFirst({
    where: { id: itemId, projectId },
  });
  if (!existing) {
    throw new AppHttpError(404, "PIPELINE_ITEM_NOT_FOUND", "Élément introuvable.");
  }

  if (input.budgetLineId) {
    const line = await prisma.budgetLine.findFirst({
      where: { id: input.budgetLineId, projectId },
      select: { id: true },
    });
    if (!line) {
      throw new AppHttpError(
        400,
        "BUDGET_LINE_NOT_FOUND",
        "Le poste budgétaire sélectionné n'appartient pas à ce projet."
      );
    }
  }

  const nextStage =
    input.stage !== undefined
      ? normalizePipelineStage(input.stage)
      : normalizePipelineStage(existing.stage);
  const nextStageIdx = PIPELINE_STAGE_META[nextStage].index;

  const nextContractSigned =
    input.contractSigned !== undefined
      ? input.contractSigned
      : existing.contractSigned || nextStageIdx >= 2;

  const updated = await prisma.talentPipelineItem.update({
    where: { id: existing.id },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.itemType !== undefined
        ? { itemType: normalizePipelineItemType(input.itemType) }
        : {}),
      ...(input.agency !== undefined ? { agency: input.agency?.trim() || null } : {}),
      ...(input.platform !== undefined
        ? { platform: input.platform?.trim() || null }
        : {}),
      ...(input.deliverable !== undefined
        ? { deliverable: input.deliverable.trim() || "Livrable à préciser" }
        : {}),
      stage: nextStage,
      contractSigned: nextContractSigned,
      ...(input.shootDate !== undefined
        ? { shootDate: input.shootDate?.trim() || null }
        : {}),
      ...(input.publishDate !== undefined
        ? { publishDate: input.publishDate?.trim() || null }
        : {}),
      ...(input.feeHt !== undefined
        ? {
            feeHt:
              Number.isFinite(input.feeHt) && input.feeHt >= 0
                ? Math.round(input.feeHt * 100) / 100
                : 0,
          }
        : {}),
      ...(input.sparkCode !== undefined
        ? { sparkCode: input.sparkCode?.trim() || null }
        : {}),
      ...(input.contentUrl !== undefined
        ? { contentUrl: input.contentUrl?.trim() || null }
        : {}),
      ...(input.budgetLineId !== undefined
        ? { budgetLineId: input.budgetLineId || null }
        : {}),
      ...(input.invoiceId !== undefined ? { invoiceId: input.invoiceId || null } : {}),
      ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
    },
    include: {
      vendor: true,
      budgetLine: { select: { id: true, category: true, objet: true } },
      invoice: { select: { id: true, invoiceNumber: true, status: true } },
    },
  });

  await prisma.auditLog.create({
    data: {
      projectId,
      actor,
      action: "PIPELINE_ITEM_UPDATED",
      targetType: "TALENT_PIPELINE",
      targetId: updated.id,
      detailsJson: JSON.stringify({
        name: updated.name,
        stage: updated.stage,
        contractSigned: updated.contractSigned,
      }),
    },
  });

  const vendorByKey = new Map<string, Vendor>();
  const matchedVendor =
    updated.vendor ??
    (await prisma.vendor.findUnique({
      where: { normalizedName: normalizeVendorKey(updated.name) },
    }));
  if (matchedVendor) vendorByKey.set(matchedVendor.normalizedName, matchedVendor);

  return serializePipelineItem(updated, vendorByKey);
}

export function resolveBriefKind(
  item: Pick<TalentPipelineItem, "itemType" | "platform" | "deliverable">,
  explicit?: BriefKind
): BriefKind {
  if (explicit) return explicit;
  if (item.itemType === "PRESTA") return "PRESTA";
  if (/event|animation|stand|salon|live|locaux/i.test(`${item.platform ?? ""} ${item.deliverable}`)) {
    return "EVENT";
  }
  return "INFLUENCE";
}

export function buildAdaptiveBriefParagraphs(params: {
  kind: BriefKind;
  project: {
    codeProjet: string;
    client: string;
    nomJeu: string;
    ficheJson: string;
  };
  item: Pick<
    TalentPipelineItem,
    "name" | "agency" | "platform" | "deliverable" | "shootDate" | "publishDate" | "feeHt" | "notes"
  >;
}): { title: string; paragraphs: string[] } {
  const { kind, project, item } = params;
  const fiche = parseProjectFiche(project.ficheJson, {
    clientName: project.client,
  });

  const cleanTag = item.name.toUpperCase().replace(/[^A-Z0-9À-Ÿ _-]+/g, "").trim();
  const kindLabel =
    kind === "INFLUENCE"
      ? "BRIEF INFLUENCEUR / CONTENU"
      : kind === "EVENT"
        ? "BRIEF ANIMATION & ÉVÉNEMENT"
        : "BRIEF PRODUCTION / PRESTATAIRE";

  const title = `[INT] BRIEF ${cleanTag} — ${project.client} (${project.codeProjet})`;

  const commonHeader = [
    `${kindLabel} · GAMERSORIGIN / L'INTRUS`,
    `Projet : ${project.client} — ${project.nomJeu} (Code Projet ${project.codeProjet})`,
    `Destinataire : ${item.name}${item.agency ? ` (${item.agency})` : ""}`,
    `1. CONTEXTE & OBJECTIFS DU PROJET\n${fiche.brief?.trim() || `Opération ${project.nomJeu} pour ${project.client}.`}`,
    fiche.kpis.length > 0
      ? `KPIs attendus : ${fiche.kpis.map((k) => (k.target ? `${k.label} (${k.target})` : k.label)).join(" · ")}`
      : "",
    `2. LIVRABLE & PÉRIMÈTRE ATTENDU\nFormat / Plateforme : ${item.platform || "À préciser"}\nLivrable : ${item.deliverable}`,
    `3. CALENDRIER CLÉ\nDate de tournage / prod : ${item.shootDate || "À confirmer"}\nDate de publication / livraison : ${item.publishDate || "À confirmer"}`,
  ];

  const specificBlock =
    kind === "INFLUENCE"
      ? [
          `4. RÈGLES CRÉATIVES, VALIDATIONS & MENTIONS LÉGALES\n• Soumission d'une V1 pour validation créa & client au minimum J-4 avant publication.\n• Mention légale obligatoire conforme ARPP / loi influence (#CollaborationCommerciale / #Publicité).\n• Transmission immédiate du Spark Code / lien de publication dès la mise en ligne.`,
          `5. FACTURATION & CONFORMITÉ\n• Mentionner obligatoirement le Code Projet ${project.codeProjet} sur la facture HT.\n• Pour toute prestation > 3 000 € HT : joindre une attestation de vigilance URSSAF de moins de 6 mois.`,
        ]
      : kind === "EVENT"
        ? [
            `4. LOGISTIQUE, DÉROULÉ & DISPOSITIF SUR PLACE\n• Prévoir arrivée 1h avant l'ouverture pour brief technique, tests matériel et repérage.\n• Respect de la charte visuelle client et des consignes sécurité / accueil public.\n• Validation des éléments de prise de parole et éventuelles dotations/lots avec le chef de projet GO.`,
            `5. CONTACTS & URGENCES JOUR J\n• Chef de projet GamersOrigin / L'Intrus en copie pour toute coordination terrain.`,
          ]
        : [
            `4. CAHIER DES CHARGES TECHNIQUE & JALONS QA\n• Livraison des versions intermédiaires (V1 / V2 / Master) dans le dossier Drive dédié 04. Production.\n• Respect strict des contraintes marque, formats d'export et délais de QA avant mise en ligne.`,
            `5. FACTURATION & CONFORMITÉ\n• Code Projet ${project.codeProjet} obligatoire sur devis et factures HT.\n• Attestation de vigilance URSSAF (< 6 mois) requise au-delà de 3 000 € HT.`,
          ];

  const clientsBlock =
    fiche.clients.length > 0
      ? `CLIENTS & PARTENAIRES\n${fiche.clients
          .map((c) => `• ${c.name}${c.websiteUrl ? ` (${c.websiteUrl})` : ""}`)
          .join("\n")}`
      : "";

  const risksBlock = fiche.risks?.trim()
    ? `POINTS DE VIGILANCE PROJET\n${fiche.risks.trim()}`
    : "";

  const notesBlock = item.notes?.trim()
    ? `NOTES SPÉCIFIQUES\n${item.notes.trim()}`
    : "";

  return {
    title,
    paragraphs: [
      ...commonHeader,
      ...specificBlock,
      clientsBlock,
      risksBlock,
      notesBlock,
    ].filter(Boolean),
  };
}

export async function generateBriefDocForPipelineItem(params: {
  prisma: PrismaClient;
  gateway: GoogleWorkspacePort;
  projectId: string;
  itemId: string;
  briefKind?: BriefKind;
  actor: string;
}): Promise<{
  briefDocId: string;
  briefDocUrl: string;
  title: string;
  kind: BriefKind;
}> {
  const { prisma, gateway, projectId, itemId, briefKind, actor } = params;

  const [project, item] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.talentPipelineItem.findFirst({ where: { id: itemId, projectId } }),
  ]);
  if (!project) {
    throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
  }
  if (!item) {
    throw new AppHttpError(404, "PIPELINE_ITEM_NOT_FOUND", "Élément introuvable.");
  }

  let targetParentId = item.driveFolderId ?? null;
  if (!targetParentId) {
    const folderNode = await prisma.driveNode.findFirst({
      where: {
        projectId,
        code: { in: item.itemType === "INFLUENCE" ? ["005", "004"] : ["004", "005"] },
        driveFileId: { not: null },
      },
      orderBy: { code: "desc" },
      select: { driveFileId: true },
    });
    targetParentId = folderNode?.driveFileId ?? project.driveInternalRootId ?? null;
  }

  if (!targetParentId) {
    throw new AppHttpError(
      412,
      "DRIVE_ROOT_MISSING",
      "Initialisez d'abord l'arborescence Drive du projet dans l'onglet Fichiers Drive pour créer le Brief Google Doc."
    );
  }

  const kind = resolveBriefKind(item, briefKind);
  const { title, paragraphs } = buildAdaptiveBriefParagraphs({
    kind,
    project,
    item,
  });

  if (!gateway.docs) {
    throw new AppHttpError(
      412,
      "GOOGLE_DOCS_UNAVAILABLE",
      "Connectez Google Workspace (Google Docs) pour générer un Brief automatiquement."
    );
  }

  const createdDoc = await gateway.docs.createDocument({
    title,
    parentId: targetParentId,
    paragraphs,
  });

  await prisma.talentPipelineItem.update({
    where: { id: item.id },
    data: {
      briefDocId: createdDoc.documentId,
      briefDocUrl: createdDoc.webViewLink,
    },
  });

  await prisma.auditLog.create({
    data: {
      projectId,
      actor,
      action: "PIPELINE_BRIEF_GENERATED",
      targetType: "TALENT_PIPELINE",
      targetId: item.id,
      detailsJson: JSON.stringify({
        name: item.name,
        kind,
        briefDocId: createdDoc.documentId,
        title: createdDoc.title,
      }),
    },
  });

  return {
    briefDocId: createdDoc.documentId,
    briefDocUrl: createdDoc.webViewLink,
    title: createdDoc.title,
    kind,
  };
}

/**
 * Automatically moves matching TalentPipelineItem(s) to FACTURE when an invoice is validated.
 */
export async function syncPipelineItemsOnInvoiceValidated(
  prisma: PrismaClient,
  params: {
    projectId: string;
    invoiceId: string;
    budgetLineId: string | null;
    vendorName: string | null;
  }
): Promise<number> {
  const candidates = await prisma.talentPipelineItem.findMany({
    where: {
      projectId: params.projectId,
      stage: { not: "FACTURE" },
    },
  });
  if (candidates.length === 0) return 0;

  const vendorKey = normalizeVendorKey(params.vendorName);
  const matchedIds: string[] = [];

  for (const item of candidates) {
    const itemKey = normalizeVendorKey(item.name);
    const nameMatch =
      vendorKey.length >= 2 &&
      itemKey.length >= 2 &&
      (itemKey === vendorKey ||
        itemKey.includes(vendorKey) ||
        vendorKey.includes(itemKey));

    if (item.invoiceId === params.invoiceId) {
      matchedIds.push(item.id);
    } else if (
      params.budgetLineId &&
      item.budgetLineId === params.budgetLineId &&
      nameMatch
    ) {
      matchedIds.push(item.id);
    } else if (!item.budgetLineId && nameMatch) {
      matchedIds.push(item.id);
    }
  }

  if (matchedIds.length === 0) return 0;

  await prisma.talentPipelineItem.updateMany({
    where: { id: { in: matchedIds } },
    data: {
      stage: "FACTURE",
      invoiceId: params.invoiceId,
      contractSigned: true,
    },
  });

  return matchedIds.length;
}
