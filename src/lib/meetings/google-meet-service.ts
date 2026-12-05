import type { PrismaClient, Project } from "@prisma/client";
import { AppHttpError } from "@/lib/errors";
import { extractCodeProjets } from "@/lib/isolation/cp-guard";
import {
  ingestKrispMeeting,
  normalizeActionItems,
  type IngestedMeetingResult,
  type KrispActionItem,
} from "@/lib/krisp/krisp-service";
import type {
  DriveFileRecord,
  DrivePort,
  GeminiPort,
  GoogleWorkspacePort,
} from "@/lib/ports";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";
const SHORTCUT_MIME = "application/vnd.google-apps.shortcut";

export interface GoogleMeetCandidate {
  docId: string;
  sourceFileId: string;
  title: string;
  folderName: string;
  modifiedTime: string | null;
  webViewLink: string;
  alreadyImported: boolean;
  importedMeetingId: string | null;
  importedProjectId: string | null;
  suggestedProjectId: string | null;
  suggestedProjectLabel: string | null;
  matchConfidence: number;
}

export interface GoogleMeetScanResult {
  folderFound: boolean;
  folderId: string | null;
  folderName: string | null;
  candidates: GoogleMeetCandidate[];
}

export interface GoogleMeetPreviewResult {
  docId: string;
  title: string;
  webViewLink: string;
  summary: string;
  participants: string[];
  keyDecisions: string[];
  actionItems: KrispActionItem[];
  rawText: string;
  extractor: "gemini" | "heuristic";
}

function normalizeMatchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchProjectForMeetTitle(
  title: string,
  projects: Array<Pick<Project, "id" | "codeProjet" | "client" | "nomJeu">>
): {
  projectId: string | null;
  projectLabel: string | null;
  confidence: number;
} {
  if (projects.length === 0) {
    return { projectId: null, projectLabel: null, confidence: 0 };
  }

  // 1. Exact CP match in title
  const cps = extractCodeProjets(title);
  for (const cp of cps) {
    const hit = projects.find((p) => p.codeProjet === cp);
    if (hit) {
      return {
        projectId: hit.id,
        projectLabel: `${hit.client} — ${hit.nomJeu} (CP ${hit.codeProjet})`,
        confidence: 99,
      };
    }
  }

  // 2. Token overlap against client + nomJeu
  const titleNorm = normalizeMatchText(title);
  const titleTokens = new Set(
    titleNorm.split(" ").filter((t) => t.length >= 2)
  );

  let best: {
    project: Pick<Project, "id" | "codeProjet" | "client" | "nomJeu">;
    score: number;
  } | null = null;

  for (const p of projects) {
    const clientNorm = normalizeMatchText(p.client);
    const gameNorm = normalizeMatchText(p.nomJeu);
    let score = 0;

    if (clientNorm.length >= 2 && titleNorm.includes(clientNorm)) {
      score += 60;
    }
    if (gameNorm.length >= 3 && titleNorm.includes(gameNorm)) {
      score += 50;
    }

    const projTokens = `${clientNorm} ${gameNorm}`
      .split(" ")
      .filter((t) => t.length >= 3);
    let overlap = 0;
    for (const tok of projTokens) {
      if (titleTokens.has(tok)) overlap++;
    }
    if (projTokens.length > 0 && overlap > 0) {
      score += Math.min(45, Math.round((overlap / projTokens.length) * 45));
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { project: p, score };
    }
  }

  if (best && best.score >= 30) {
    return {
      projectId: best.project.id,
      projectLabel: `${best.project.client} — ${best.project.nomJeu} (CP ${best.project.codeProjet})`,
      confidence: Math.min(96, best.score),
    };
  }

  return { projectId: null, projectLabel: null, confidence: 0 };
}

function cleanMeetTitle(rawName: string, folderName: string): string {
  const base = rawName
    .replace(/\s*-\s*Notes\s+(?:de|par)\s+Gemini$/i, "")
    .replace(/\s*-\s*Notes\s+by\s+Gemini$/i, "")
    .replace(/\s*-\s*Transcript$/i, "")
    .trim();
  return base || folderName || "Réunion Google Meet";
}

async function resolveShortcutToDoc(
  drive: DrivePort,
  file: DriveFileRecord
): Promise<{ docId: string; mimeType: string; name: string; webViewLink: string | null } | null> {
  if (file.mimeType === GOOGLE_DOC_MIME) {
    return {
      docId: file.id,
      mimeType: file.mimeType,
      name: file.name,
      webViewLink: file.webViewLink ?? null,
    };
  }

  if (file.mimeType === SHORTCUT_MIME) {
    const targetId = file.shortcutDetails?.targetId;
    const targetMime = file.shortcutDetails?.targetMimeType;
    if (targetId && (!targetMime || targetMime === GOOGLE_DOC_MIME)) {
      if (targetMime === GOOGLE_DOC_MIME) {
        return {
          docId: targetId,
          mimeType: GOOGLE_DOC_MIME,
          name: file.name,
          webViewLink: `https://docs.google.com/document/d/${targetId}/edit`,
        };
      }
      try {
        const meta = await drive.getFileMetadata(targetId);
        if (meta.mimeType === GOOGLE_DOC_MIME && !meta.trashed) {
          return {
            docId: meta.id,
            mimeType: meta.mimeType,
            name: meta.name || file.name,
            webViewLink:
              meta.webViewLink ?? `https://docs.google.com/document/d/${meta.id}/edit`,
          };
        }
      } catch {
        return null;
      }
    }
  }

  return null;
}

export async function scanGoogleMeetFolder(params: {
  prisma: PrismaClient;
  drive: DrivePort;
  projects: Array<Pick<Project, "id" | "codeProjet" | "client" | "nomJeu">>;
  maxSubfolders?: number;
}): Promise<GoogleMeetScanResult> {
  const { prisma, drive, projects, maxSubfolders = 25 } = params;

  const folderSearch = await drive.listFiles({
    q: `(name = 'Google Meet' or name = 'Meet Recordings') and mimeType = '${FOLDER_MIME}' and trashed = false`,
    pageSize: 10,
    orderBy: "modifiedTime desc",
  });

  const meetFolder =
    folderSearch.files.find((f) => f.name === "Google Meet") ??
    folderSearch.files[0] ??
    null;

  if (!meetFolder) {
    return {
      folderFound: false,
      folderId: null,
      folderName: null,
      candidates: [],
    };
  }

  const rootChildren = await drive.listChildren(meetFolder.id);
  const activeChildren = rootChildren.filter((c) => !c.trashed);

  const rawDocs: Array<{
    docId: string;
    sourceFileId: string;
    title: string;
    folderName: string;
    modifiedTime: string | null;
    webViewLink: string;
  }> = [];
  const seenDocIds = new Set<string>();

  const pushIfNew = (item: {
    docId: string;
    sourceFileId: string;
    title: string;
    folderName: string;
    modifiedTime: string | null;
    webViewLink: string;
  }) => {
    if (seenDocIds.has(item.docId)) return;
    seenDocIds.add(item.docId);
    rawDocs.push(item);
  };

  // Direct docs/shortcuts inside Google Meet root
  for (const child of activeChildren) {
    if (child.mimeType === FOLDER_MIME) continue;
    const resolved = await resolveShortcutToDoc(drive, child);
    if (resolved) {
      pushIfNew({
        docId: resolved.docId,
        sourceFileId: child.id,
        title: cleanMeetTitle(resolved.name, meetFolder.name),
        folderName: meetFolder.name,
        modifiedTime: child.modifiedTime ?? null,
        webViewLink:
          resolved.webViewLink ??
          `https://docs.google.com/document/d/${resolved.docId}/edit`,
      });
    }
  }

  // Subfolders inside Google Meet (one folder per meeting)
  const subfolders = activeChildren
    .filter((c) => c.mimeType === FOLDER_MIME)
    .sort((a, b) => (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? ""))
    .slice(0, maxSubfolders);

  const subResults = await Promise.all(
    subfolders.map(async (sub) => {
      try {
        const subFiles = await drive.listChildren(sub.id);
        return { sub, files: subFiles.filter((f) => !f.trashed) };
      } catch {
        return { sub, files: [] as DriveFileRecord[] };
      }
    })
  );

  for (const { sub, files } of subResults) {
    // Prefer Gemini Notes docs over raw transcripts if multiple docs exist in the same folder
    const sorted = [...files].sort((a, b) => {
      const aIsNotes = /notes|résumé|resume|gemini/i.test(a.name) ? 1 : 0;
      const bIsNotes = /notes|résumé|resume|gemini/i.test(b.name) ? 1 : 0;
      if (aIsNotes !== bIsNotes) return bIsNotes - aIsNotes;
      return (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? "");
    });

    for (const file of sorted) {
      if (file.mimeType === FOLDER_MIME) continue;
      const resolved = await resolveShortcutToDoc(drive, file);
      if (!resolved) continue;
      pushIfNew({
        docId: resolved.docId,
        sourceFileId: file.id,
        title: cleanMeetTitle(resolved.name, sub.name),
        folderName: `${meetFolder.name} / ${sub.name}`,
        modifiedTime: file.modifiedTime ?? sub.modifiedTime ?? null,
        webViewLink:
          resolved.webViewLink ??
          `https://docs.google.com/document/d/${resolved.docId}/edit`,
      });
      // Take the primary notes doc per meeting subfolder to avoid listing duplicate transcript + notes
      break;
    }
  }

  rawDocs.sort((a, b) =>
    (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? "")
  );
  const limited = rawDocs.slice(0, 40);

  const externalIds = limited.map((d) => `gmeet:${d.docId}`);
  const existingNotes =
    externalIds.length > 0
      ? await prisma.meetingNote.findMany({
          where: { externalId: { in: externalIds } },
          select: { id: true, projectId: true, externalId: true },
        })
      : [];
  const existingMap = new Map(
    existingNotes.map((n) => [n.externalId ?? "", n])
  );

  const candidates: GoogleMeetCandidate[] = limited.map((d) => {
    const imported = existingMap.get(`gmeet:${d.docId}`);
    const match = matchProjectForMeetTitle(`${d.title} ${d.folderName}`, projects);
    return {
      docId: d.docId,
      sourceFileId: d.sourceFileId,
      title: d.title,
      folderName: d.folderName,
      modifiedTime: d.modifiedTime,
      webViewLink: d.webViewLink,
      alreadyImported: Boolean(imported),
      importedMeetingId: imported?.id ?? null,
      importedProjectId: imported?.projectId ?? null,
      suggestedProjectId: imported?.projectId ?? match.projectId,
      suggestedProjectLabel: match.projectLabel,
      matchConfidence: match.confidence,
    };
  });

  return {
    folderFound: true,
    folderId: meetFolder.id,
    folderName: meetFolder.name,
    candidates,
  };
}

export function parseMeetingTextDeterministically(
  title: string,
  rawText: string
): {
  summary: string;
  participants: string[];
  keyDecisions: string[];
  actionItems: KrispActionItem[];
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const summaryLines: string[] = [];
  const participants = new Set<string>();
  const decisions: string[] = [];
  const actions: KrispActionItem[] = [];

  let section: "summary" | "decisions" | "actions" | "participants" | "other" =
    "summary";

  for (const line of lines) {
    if (/^(?:participants?|invit[eé]s?|attendees?)\s*:?/i.test(line)) {
      const rest = line.replace(/^(?:participants?|invit[eé]s?|attendees?)\s*:?\s*/i, "");
      if (rest) {
        for (const p of rest.split(/[,;]+/)) {
          if (p.trim()) participants.add(p.trim());
        }
      }
      section = "participants";
      continue;
    }
    if (/^(?:d[eé]cisions?|key\s*decisions?|points?\s*act[eé]s?)/i.test(line)) {
      section = "decisions";
      continue;
    }
    if (
      /^(?:[eé]tapes?\s*suivantes?|suggested\s*next\s*steps?|next\s*steps?|actions?|action\s*items?|[àa]\s*faire|prochaines?\s*[eé]tapes?)/i.test(
        line
      )
    ) {
      section = "actions";
      continue;
    }
    if (/^(?:r[eé]sum[eé]|summary|overview|d[eé]tails?)/i.test(line)) {
      section = "summary";
      continue;
    }
    if (/^(?:transcription|transcript)/i.test(line)) {
      section = "other";
      continue;
    }

    const cleaned = line.replace(/^[-*•☐☑✓\[\]\s]+/, "").trim();
    if (!cleaned) continue;

    if (section === "participants") {
      if (cleaned.length <= 60) participants.add(cleaned);
    } else if (section === "decisions") {
      decisions.push(cleaned);
    } else if (section === "actions") {
      const ownerMatch = cleaned.match(/^([A-ZÀ-ÿ][a-zà-ÿ]+(?:\s+[A-ZÀ-ÿ][a-zà-ÿ]+)?)\s*(?::|doit|va)\s+(.+)$/);
      if (ownerMatch) {
        actions.push({
          text: ownerMatch[2].trim(),
          owner: ownerMatch[1].trim(),
          dueDate: null,
        });
      } else {
        actions.push({ text: cleaned, owner: null, dueDate: null });
      }
    } else if (section === "summary" && summaryLines.length < 6) {
      summaryLines.push(cleaned);
    }
  }

  return {
    summary:
      summaryLines.join(" ").slice(0, 1200) ||
      `Compte rendu Google Meet « ${title} ».`,
    participants: Array.from(participants).slice(0, 20),
    keyDecisions: decisions.slice(0, 12),
    actionItems: actions.slice(0, 20),
  };
}

export async function previewGoogleMeetDoc(params: {
  gateway: GoogleWorkspacePort;
  gemini?: GeminiPort | null;
  docId: string;
  fallbackTitle?: string;
  projectContext?: { codeProjet: string; client: string; nomJeu: string };
}): Promise<GoogleMeetPreviewResult> {
  const { gateway, gemini, docId, fallbackTitle, projectContext } = params;

  let title = fallbackTitle?.trim() || "Réunion Google Meet";
  let webViewLink = `https://docs.google.com/document/d/${docId}/edit`;
  let rawText = "";

  try {
    if (!gateway.docs) {
      throw new Error("Docs adapter unavailable");
    }
    const docSummary = await gateway.docs.getDocumentSummary(docId);
    title = cleanMeetTitle(docSummary.title || title, title);
    if (docSummary.webViewLink) webViewLink = docSummary.webViewLink;
    rawText = docSummary.paragraphs.join("\n").trim() || docSummary.previewText;
  } catch {
    // Fallback to Drive plain-text export if Docs API scope is restricted
    try {
      const exported = await gateway.drive.exportFile(docId, "text/plain");
      rawText = exported.toString("utf8").trim();
    } catch {
      throw new AppHttpError(
        422,
        "MEET_DOC_UNREADABLE",
        "Impossible de lire le contenu de ce document Google Meet. Vérifiez les droits d'accès Google Docs."
      );
    }
  }

  if (!rawText) {
    return {
      docId,
      title,
      webViewLink,
      summary: `Compte rendu Google Meet « ${title} » (document vide).`,
      participants: [],
      keyDecisions: [],
      actionItems: [],
      rawText: "",
      extractor: "heuristic",
    };
  }

  if (gemini?.extractMeetingNotes) {
    try {
      const ai = await gemini.extractMeetingNotes({
        title,
        rawText,
        projectContext,
      });
      if (ai.summary || ai.actionItems.length > 0 || ai.keyDecisions.length > 0) {
        return {
          docId,
          title,
          webViewLink,
          summary: ai.summary || `Compte rendu Google Meet « ${title} ».`,
          participants: ai.participants,
          keyDecisions: ai.keyDecisions,
          actionItems: normalizeActionItems(ai.actionItems),
          rawText: rawText.slice(0, 30_000),
          extractor: "gemini",
        };
      }
    } catch {
      // Graceful fallback to deterministic parser
    }
  }

  const parsed = parseMeetingTextDeterministically(title, rawText);
  return {
    docId,
    title,
    webViewLink,
    summary: parsed.summary,
    participants: parsed.participants,
    keyDecisions: parsed.keyDecisions,
    actionItems: parsed.actionItems,
    rawText: rawText.slice(0, 30_000),
    extractor: "heuristic",
  };
}

export async function importGoogleMeetNote(params: {
  prisma: PrismaClient;
  gateway: GoogleWorkspacePort;
  projectId: string;
  actor: string;
  currentUserId?: string | null;
  input: {
    docId: string;
    title: string;
    meetingDate?: string | null;
    participants?: string[];
    summary: string;
    keyDecisions?: string[];
    actionItems?: KrispActionItem[];
    selectedActionIndexes?: number[];
    rawTranscript?: string | null;
  };
}): Promise<{
  ingested: IngestedMeetingResult;
  createdTasksCount: number;
  createdTasks: Array<{ id: string; tache: string; owner: string | null }>;
}> {
  const { prisma, gateway, projectId, actor, currentUserId, input } = params;
  const externalId = `gmeet:${input.docId.trim()}`;

  const normalizedActions = normalizeActionItems(input.actionItems);

  const ingested = await ingestKrispMeeting(
    prisma,
    {
      projectId,
      externalId,
      source: "GOOGLE_MEET",
      title: input.title,
      meetingDate: input.meetingDate ?? new Date().toISOString(),
      participants: input.participants ?? [],
      summary: input.summary,
      keyDecisions: input.keyDecisions ?? [],
      actionItems: normalizedActions,
      rawTranscript: input.rawTranscript ?? null,
    },
    { drivePort: gateway.drive }
  );

  const selectedIndexes = Array.from(
    new Set(
      (input.selectedActionIndexes ?? []).filter(
        (idx) =>
          Number.isInteger(idx) && idx >= 0 && idx < normalizedActions.length
      )
    )
  ).sort((a, b) => a - b);

  let createdTasks: Array<{ id: string; tache: string; owner: string | null }> =
    [];

  if (selectedIndexes.length > 0) {
    const meetingRow = await prisma.meetingNote.findUnique({
      where: { id: ingested.meeting.id },
      select: { convertedActionIndexesJson: true },
    });
    let alreadyConverted: number[] = [];
    try {
      const parsed = JSON.parse(meetingRow?.convertedActionIndexesJson || "[]");
      if (Array.isArray(parsed)) {
        alreadyConverted = parsed.filter((n): n is number => typeof n === "number");
      }
    } catch {
      alreadyConverted = [];
    }

    const toCreate = selectedIndexes.filter(
      (idx) => !alreadyConverted.includes(idx)
    );

    if (toCreate.length > 0) {
      const mergedConverted = Array.from(
        new Set([...alreadyConverted, ...toCreate])
      ).sort((a, b) => a - b);

      createdTasks = await prisma.$transaction(async (tx) => {
        const list: Array<{ id: string; tache: string; owner: string | null }> =
          [];
        for (const idx of toCreate) {
          const item = normalizedActions[idx];
          if (!item) continue;
          const parsedDate =
            item.dueDate && !Number.isNaN(Date.parse(item.dueDate))
              ? new Date(item.dueDate)
              : null;
          const created = await tx.retroTask.create({
            data: {
              projectId,
              phase: "Suivi Réunions (Google Meet)",
              etape: input.title.slice(0, 80),
              tache: item.text,
              owner: item.owner || "Équipe projet",
              ownerUserId: currentUserId ?? null,
              endDate: parsedDate,
              status: "A_FAIRE",
            },
            select: { id: true, tache: true, owner: true },
          });
          list.push(created);
        }

        await tx.meetingNote.update({
          where: { id: ingested.meeting.id },
          data: {
            convertedActionIndexesJson: JSON.stringify(mergedConverted),
          },
        });

        return list;
      });
    }
  }

  await prisma.auditLog.create({
    data: {
      projectId,
      actor,
      action: "GOOGLE_MEET_IMPORTED",
      targetType: "MEETING_NOTE",
      targetId: ingested.meeting.id,
      detailsJson: JSON.stringify({
        sourceDocId: input.docId,
        title: input.title,
        driveFileId: ingested.meeting.driveFileId,
        createdTasksCount: createdTasks.length,
      }),
    },
  });

  return {
    ingested,
    createdTasksCount: createdTasks.length,
    createdTasks,
  };
}
