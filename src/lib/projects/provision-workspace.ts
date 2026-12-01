import type { PrismaClient, Project } from "@prisma/client";
import { pushBudgetToAttachedSheet } from "@/lib/budget/service";
import {
  provisionProjectTemplateCopies,
  provisionProjectTree,
} from "@/lib/drive/tree-service";
import type { GoogleWorkspacePort } from "@/lib/ports";
import { exportOrUpdateRetroplanningGoogleSheet } from "@/lib/retroplanning/export-service";

export interface CompleteWorkspaceProvisioningResult {
  project: Project;
  internalNodesCount: number;
  externalNodesCount: number;
  workspaceFiles: {
    budgetSheetId: string | null;
    retroplanningSheetId: string | null;
    reportingSheetId: string | null;
    weeklyTemplateSlidesId: string | null;
    reportingTemplateSlidesId: string | null;
  };
  warnings: string[];
}

/**
 * Provisions the complete agency project architecture matching the Caisse d'Épargne pilot:
 * 1. 61 internal Drive folders (001.* -> 006.*) + 8 [EXT] client mirror folders
 * 2. Project-specific Budget Google Sheet in 001.1 (populated from the project's budget lines + sync baseline)
 * 3. Project-specific Retroplanning Google Sheet in 002.1 (populated from the project's retro tasks)
 * 4. Project-specific copies of the Reporting Sheet (006.2), Weekly Slides template (003.2),
 *    and Reporting Slides template (006.3)
 */
export async function provisionCompleteProjectWorkspace(params: {
  prisma: PrismaClient;
  gateway: GoogleWorkspacePort;
  projectId: string;
  actor?: string;
}): Promise<CompleteWorkspaceProvisioningResult> {
  const { prisma, gateway, projectId, actor = "user" } = params;

  const tree = await provisionProjectTree(prisma, gateway.drive, projectId);
  const warnings: string[] = [];

  const [budgetRes, retroRes, templatesRes] = await Promise.allSettled([
    pushBudgetToAttachedSheet({
      prisma,
      getGoogleGateway: async () => gateway,
      projectId,
    }),
    exportOrUpdateRetroplanningGoogleSheet(prisma, gateway, projectId, actor),
    provisionProjectTemplateCopies(prisma, gateway.drive, projectId),
  ]);

  if (budgetRes.status === "rejected") {
    warnings.push(
      `Feuille Budget (001.1) non initialisée : ${
        budgetRes.reason instanceof Error
          ? budgetRes.reason.message
          : "erreur inconnue"
      }`
    );
  }
  if (retroRes.status === "rejected") {
    warnings.push(
      `Feuille Rétroplanning (002.1) non initialisée : ${
        retroRes.reason instanceof Error
          ? retroRes.reason.message
          : "erreur inconnue"
      }`
    );
  }
  if (templatesRes.status === "rejected") {
    warnings.push(
      `Modèles Reporting / Weekly non initialisés : ${
        templatesRes.reason instanceof Error
          ? templatesRes.reason.message
          : "erreur inconnue"
      }`
    );
  } else if (templatesRes.value.warnings.length > 0) {
    warnings.push(...templatesRes.value.warnings);
  }

  const refreshed =
    (await prisma.project.findUnique({ where: { id: projectId } })) ??
    tree.project;

  return {
    project: refreshed,
    internalNodesCount: tree.internalNodesCount,
    externalNodesCount: tree.externalNodesCount,
    workspaceFiles: {
      budgetSheetId: refreshed.budgetSheetId,
      retroplanningSheetId: refreshed.retroplanningSheetId,
      reportingSheetId: refreshed.reportingSheetId,
      weeklyTemplateSlidesId: refreshed.weeklyTemplateSlidesId,
      reportingTemplateSlidesId: refreshed.reportingTemplateSlidesId,
    },
    warnings,
  };
}
