import { NextRequest, NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api-error";
import {
  assertProjectAccess,
  buildVisibleInvoicesWhere,
  getCurrentUser,
} from "@/lib/auth/session";
import { getGoogleGateway } from "@/lib/container";
import {
  INTERNAL_FOLDER_TREE,
  getSyncPolicy,
  isRetroplanningNodeCode,
  type ValidationStatus,
} from "@/lib/drive/sync-policy";
import { AppHttpError } from "@/lib/errors";
import {
  PROD_IMMUTABLE_IDS,
  isSandboxModeEnabled,
} from "@/lib/google/sandbox-guard";
import { prisma } from "@/lib/prisma";

const WORKSPACE_SUMMARY_NODE_CODES = [
  "001.1",
  "001.3",
  "002.1",
  "002.3",
  "003.2",
  "006.2",
  "006.3",
] as const;

const FOLDER_NAME_BY_CODE = new Map<string, string>(
  INTERNAL_FOLDER_TREE.map((f) => [f.code, f.name])
);

function buildLinkedFileUrl(code: string, fileId: string): string {
  if (code === "001.1" || code === "002.1" || code === "006.2") {
    return `https://docs.google.com/spreadsheets/d/${fileId}/edit`;
  }
  if (code === "003.2" || code === "006.3") {
    return `https://docs.google.com/presentation/d/${fileId}/edit`;
  }
  if (code === "002.3") {
    return `https://docs.google.com/document/d/${fileId}/edit`;
  }
  return `https://drive.google.com/file/d/${fileId}/view`;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, id, currentUser, "VIEW");

    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        id: true,
        codeProjet: true,
        client: true,
        nomJeu: true,
        category: true,
        isSandbox: true,
        driveInternalRootId: true,
        driveExternalRootId: true,
        budgetSheetId: true,
        retroplanningSheetId: true,
        reportingSheetId: true,
        weeklyTemplateSlidesId: true,
        reportingTemplateSlidesId: true,
        gmailLabelId: true,
        calendarId: true,
      },
    });

    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const [
      driveNodes,
      pennylaneDraftsCount,
      latestInvoiceDraft,
      weeklyDraftsCount,
      latestWeeklyDraft,
      pendingInvoicesCount,
      cpConflictCount,
      gmailScannedInvoicesCount,
      pendingRetroProposalsCount,
      meetingNotesCount,
      latestMeetingNote,
    ] = await Promise.all([
      prisma.driveNode.findMany({
        where: { projectId: id },
        include: { syncStatus: true },
        orderBy: [{ updatedAt: "desc" }],
      }),
      prisma.invoice.count({
        where: {
          ...buildVisibleInvoicesWhere(id, currentUser),
          pennylaneDraftId: { not: null },
        },
      }),
      prisma.invoice.findFirst({
        where: {
          ...buildVisibleInvoicesWhere(id, currentUser),
          pennylaneDraftId: { not: null },
        },
        orderBy: { updatedAt: "desc" },
        select: { pennylaneDraftId: true },
      }),
      prisma.weeklyReport.count({
        where: {
          projectId: id,
          gmailDraftId: { not: null },
        },
      }),
      prisma.weeklyReport.findFirst({
        where: {
          projectId: id,
          gmailDraftId: { not: null },
        },
        orderBy: { createdAt: "desc" },
        select: { gmailDraftId: true },
      }),
      prisma.invoice.count({
        where: {
          ...buildVisibleInvoicesWhere(id, currentUser, { onlyPending: true }),
          status: "PENDING_VALIDATION",
        },
      }),
      prisma.invoice.count({
        where: buildVisibleInvoicesWhere(id, currentUser, {
          onlyConflicts: true,
        }),
      }),
      prisma.invoice.count({
        where: {
          ...buildVisibleInvoicesWhere(id, currentUser),
          gmailMessageId: { not: null },
        },
      }),
      prisma.retroProposal.count({
        where: {
          projectId: id,
          status: "PENDING",
        },
      }),
      prisma.meetingNote.count({
        where: { projectId: id },
      }),
      prisma.meetingNote.findFirst({
        where: { projectId: id, driveFileId: { not: null } },
        orderBy: { meetingDate: "desc" },
        select: { driveFileId: true },
      }),
    ]);

    const folderByCode = new Map<string, (typeof driveNodes)[number]>();
    for (const node of driveNodes) {
      if (node.isFolder && !folderByCode.has(node.code)) {
        folderByCode.set(node.code, node);
      }
    }

    const dedicatedFileByCode: Record<string, string | null> = {
      "001.1": project.budgetSheetId,
      "002.1": project.retroplanningSheetId,
      "003.2": project.weeklyTemplateSlidesId,
      "006.2": project.reportingSheetId,
      "006.3": project.reportingTemplateSlidesId,
      "002.3": latestMeetingNote?.driveFileId ?? null,
    };

    const nodes = WORKSPACE_SUMMARY_NODE_CODES.map((code) => {
      const folderNode = folderByCode.get(code) ?? null;
      const policy = getSyncPolicy(code);
      const childFile = driveNodes.find(
        (n) =>
          !n.isFolder &&
          Boolean(n.driveFileId) &&
          ((folderNode && n.parentNodeId === folderNode.id) ||
            n.code.startsWith(`${code}.`))
      );
      const linkedFileId =
        dedicatedFileByCode[code] ?? childFile?.driveFileId ?? null;
      const driveFileId = folderNode?.driveFileId ?? null;

      return {
        code,
        name: folderNode?.name ?? FOLDER_NAME_BY_CODE.get(code) ?? code,
        driveFileId,
        driveUrl: driveFileId
          ? `https://drive.google.com/drive/folders/${driveFileId}`
          : null,
        linkedFileId,
        linkedFileUrl: linkedFileId
          ? buildLinkedFileUrl(code, linkedFileId)
          : null,
        syncMode: policy.syncMode,
        extMirrorCode: policy.extMirrorCode,
        extMirrorFileId: folderNode?.extMirrorFileId ?? null,
        validationStatus:
          (folderNode?.syncStatus?.validationStatus as ValidationStatus) ??
          "BROUILLON_INTERNE",
        driftDetected: Boolean(folderNode?.syncStatus?.driftDetected),
        isRetroplanningLocked: isRetroplanningNodeCode(code),
        isProdImmutable: Boolean(
          (driveFileId && PROD_IMMUTABLE_IDS.has(driveFileId)) ||
            (linkedFileId && PROD_IMMUTABLE_IDS.has(linkedFileId))
        ),
      };
    });

    const rawCalendarId = project.calendarId?.trim() || null;
    const isSecondaryCalendar = Boolean(
      rawCalendarId && rawCalendarId.toLowerCase() !== "primary"
    );
    const calendarUrl = isSecondaryCalendar
      ? `https://calendar.google.com/calendar/u/0?cid=${encodeURIComponent(rawCalendarId!)}`
      : null;

    let liveEventsAvailable = false;
    let events: Array<{
      id: string;
      summary: string;
      description?: string;
      start: string | null;
      end: string | null;
      status?: string;
      source: "google" | "local_db";
    }> = [];

    if (isSecondaryCalendar && rawCalendarId) {
      try {
        const gateway = await getGoogleGateway(
          id,
          prisma,
          currentUser?.id ?? null
        );
        const googleEvents = await gateway.calendar.listEvents({
          calendarId: rawCalendarId,
          timeMin: new Date().toISOString(),
        });
        liveEventsAvailable = true;
        events = googleEvents.slice(0, 5).map((ev) => ({
          id: ev.id,
          summary: ev.summary,
          ...(ev.description ? { description: ev.description } : {}),
          start: ev.start?.dateTime ?? ev.start?.date ?? null,
          end: ev.end?.dateTime ?? ev.end?.date ?? null,
          ...(ev.status ? { status: ev.status } : {}),
          source: "google" as const,
        }));
      } catch {
        liveEventsAvailable = false;
      }
    }

    if (!liveEventsAvailable) {
      const dbEvents = await prisma.calendarEvent.findMany({
        where: {
          projectId: id,
          status: { in: ["SCHEDULED", "ACTIVE"] },
          endAt: { gte: new Date() },
        },
        orderBy: { startAt: "asc" },
        take: 5,
      });
      events = dbEvents.map((ev) => ({
        id: ev.id,
        summary: ev.title,
        start: ev.startAt.toISOString(),
        end: ev.endAt.toISOString(),
        status: ev.status,
        source: "local_db" as const,
      }));
    }

    const prodImmutableIds = Array.from(PROD_IMMUTABLE_IDS);
    const hasProdImmutableReference = [
      project.driveInternalRootId,
      project.driveExternalRootId,
      project.budgetSheetId,
      project.retroplanningSheetId,
      project.reportingSheetId,
      project.weeklyTemplateSlidesId,
      project.reportingTemplateSlidesId,
    ].some((refId) => Boolean(refId && PROD_IMMUTABLE_IDS.has(refId)));

    return NextResponse.json({
      project: {
        id: project.id,
        codeProjet: project.codeProjet,
        client: project.client,
        nomJeu: project.nomJeu,
        category: project.category,
        isSandbox: project.isSandbox,
        driveInternalRootId: project.driveInternalRootId,
        driveExternalRootId: project.driveExternalRootId,
        calendarId: project.calendarId,
      },
      drive: {
        internalRootUrl: project.driveInternalRootId
          ? `https://drive.google.com/drive/folders/${project.driveInternalRootId}`
          : null,
        externalRootUrl: project.driveExternalRootId
          ? `https://drive.google.com/drive/folders/${project.driveExternalRootId}`
          : null,
        nodes,
      },
      gmail: {
        draftFirstEnforced: true as const,
        gmailInboxDraftsUrl: "https://mail.google.com/mail/u/0/#drafts",
        gmailLabelId: project.gmailLabelId ?? null,
        pennylaneDraftsCount,
        weeklyDraftsCount,
        totalDraftsCount: pennylaneDraftsCount + weeklyDraftsCount,
        latestWeeklyDraftId: latestWeeklyDraft?.gmailDraftId ?? null,
        latestInvoiceDraftId: latestInvoiceDraft?.pennylaneDraftId ?? null,
        pendingInvoicesCount,
        cpConflictCount,
        gmailScannedInvoicesCount,
        pendingRetroProposalsCount,
        meetingNotesCount,
      },
      calendar: {
        calendarId: project.calendarId ?? null,
        calendarUrl,
        isSecondaryCalendar,
        liveEventsAvailable,
        events,
      },
      r4Compliance: {
        retroplanningLocked: true as const,
        retroplanningNodeCode: "002.1" as const,
        retroplanningPolicy: "NO_PERMANENT_EXT_SYNC" as const,
        prodImmutableIds,
        hasProdImmutableReference,
        sandboxModeEnabled: isSandboxModeEnabled(),
        gmailDraftFirstOnly: true as const,
        invoicesHtOnly: true as const,
        budgetThresholds: {
          vigilancePct: 90,
          settledPct: 100,
          overrunMinExclusivePct: 100,
        },
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
