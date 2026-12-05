"use client";

import {
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  ListChecks,
  RefreshCw,
  Sparkles,
  Video,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Modal, Skeleton } from "@/components/ui";
import { showToast } from "@/lib/toast";

interface MeetCandidate {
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

interface MeetProjectOption {
  id: string;
  codeProjet: string;
  client: string;
  nomJeu: string;
  label: string;
}

interface MeetPreviewData {
  docId: string;
  title: string;
  webViewLink: string;
  summary: string;
  participants: string[];
  keyDecisions: string[];
  actionItems: Array<{
    text: string;
    owner?: string | null;
    dueDate?: string | null;
  }>;
  rawText: string;
  extractor: "gemini" | "heuristic";
}

function formatDateFr(iso: string | null): string {
  if (!iso) return "Date inconnue";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function GoogleMeetImportModal({
  open,
  onClose,
  activeProjectId,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  activeProjectId: string | null;
  onImported: (projectId: string, meetingId: string) => Promise<void>;
}) {
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [folderFound, setFolderFound] = useState(true);
  const [candidates, setCandidates] = useState<MeetCandidate[]>([]);
  const [projects, setProjects] = useState<MeetProjectOption[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [targetProjectByDoc, setTargetProjectByDoc] = useState<
    Record<string, string>
  >({});

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [preview, setPreview] = useState<MeetPreviewData | null>(null);
  const [selectedActionIndexes, setSelectedActionIndexes] = useState<number[]>(
    []
  );
  const [importing, setImporting] = useState(false);

  const runScan = useCallback(async () => {
    setScanning(true);
    setScanError(null);
    try {
      const res = await fetch("/api/meetings/google-meet/scan", {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        folderFound?: boolean;
        candidates?: MeetCandidate[];
        projects?: MeetProjectOption[];
        error?: string;
      };
      if (!res.ok) {
        setScanError(
          json.error ??
            "Impossible de scanner le dossier Google Meet. Vérifiez votre connexion Google Workspace."
        );
        return;
      }
      const list = json.candidates ?? [];
      const projList = json.projects ?? [];
      setFolderFound(Boolean(json.folderFound));
      setCandidates(list);
      setProjects(projList);

      const defaults: Record<string, string> = {};
      for (const c of list) {
        defaults[c.docId] =
          c.suggestedProjectId || activeProjectId || projList[0]?.id || "";
      }
      setTargetProjectByDoc(defaults);

      const firstNew = list.find((c) => !c.alreadyImported) ?? list[0] ?? null;
      setSelectedDocId(firstNew?.docId ?? null);
    } finally {
      setScanning(false);
    }
  }, [activeProjectId]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      if (open) {
        await runScan();
      } else {
        setPreview(null);
        setPreviewError(null);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [open, runScan]);

  const selectedCandidate =
    candidates.find((c) => c.docId === selectedDocId) ?? null;

  const loadPreview = useCallback(
    async (candidate: MeetCandidate, chosenProjectId: string) => {
      setPreviewLoading(true);
      setPreviewError(null);
      setPreview(null);
      try {
        const res = await fetch("/api/meetings/google-meet/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            docId: candidate.docId,
            title: candidate.title,
            projectId: chosenProjectId || undefined,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          preview?: MeetPreviewData;
          error?: string;
        };
        if (!res.ok || !json.preview) {
          setPreviewError(
            json.error ?? "Impossible d'analyser ce document Google Meet."
          );
          return;
        }
        setPreview(json.preview);
        setSelectedActionIndexes(
          json.preview.actionItems.map((_, idx) => idx)
        );
      } finally {
        setPreviewLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open || !selectedCandidate) return;
    let active = true;
    const chosenProj =
      targetProjectByDoc[selectedCandidate.docId] ||
      selectedCandidate.suggestedProjectId ||
      activeProjectId ||
      "";
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadPreview(selectedCandidate, chosenProj);
    };
    void run();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedCandidate?.docId]);

  function toggleAction(idx: number) {
    setSelectedActionIndexes((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  }

  async function handleImport() {
    if (!selectedCandidate || !preview) return;
    const chosenProjectId =
      targetProjectByDoc[selectedCandidate.docId] ||
      activeProjectId ||
      projects[0]?.id;
    if (!chosenProjectId) {
      showToast("Sélectionnez un projet cible avant d'importer.", "error");
      return;
    }

    setImporting(true);
    try {
      const res = await fetch(
        `/api/projects/${chosenProjectId}/meetings/import-meet`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            docId: selectedCandidate.docId,
            title: preview.title || selectedCandidate.title,
            meetingDate: selectedCandidate.modifiedTime,
            participants: preview.participants,
            summary: preview.summary,
            keyDecisions: preview.keyDecisions,
            actionItems: preview.actionItems,
            selectedActionIndexes,
            rawTranscript: preview.rawText,
          }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        meeting?: { id: string };
        createdTasksCount?: number;
        savedToDrive?: boolean;
        driveWarning?: string | null;
        error?: string;
      };
      if (!res.ok || !json.meeting) {
        showToast(json.error ?? "Échec de l'import Google Meet.", "error");
        return;
      }

      setCandidates((prev) =>
        prev.map((c) =>
          c.docId === selectedCandidate.docId
            ? {
                ...c,
                alreadyImported: true,
                importedMeetingId: json.meeting!.id,
                importedProjectId: chosenProjectId,
              }
            : c
        )
      );

      const tasksMsg =
        (json.createdTasksCount ?? 0) > 0
          ? ` + ${json.createdTasksCount} tâche(s) créée(s)`
          : "";
      const driveMsg = json.savedToDrive
        ? " · copié dans 02.3"
        : json.driveWarning
          ? ` · ${json.driveWarning}`
          : "";
      showToast(`CR Google Meet importé${tasksMsg}${driveMsg}`);
      await onImported(chosenProjectId, json.meeting.id);
    } finally {
      setImporting(false);
    }
  }

  const newCount = candidates.filter((c) => !c.alreadyImported).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel="Importer depuis Google Meet (Drive)"
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--go-border)] pb-3">
          <div>
            <h2 className="text-base font-bold text-[var(--go-text)]">
              Importer depuis Google Meet (Drive)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--go-muted)]">
              Détecte les notes Gemini Meet dans votre dossier Drive « Google Meet », crée une copie dans 02.3 Comptes Rendus et convertit les actions en tâches.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Fermer
          </Button>
        </div>
        {/* Top controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--go-border)] pb-3">
          <div className="flex items-center gap-2 text-xs text-[var(--go-muted)]">
            <Video className="h-4 w-4 text-[var(--go-primary)]" />
            <span>
              {scanning
                ? "Scan du dossier Drive « Google Meet »..."
                : folderFound
                  ? `${candidates.length} réunion(s) trouvée(s) · ${newCount} nouvelle(s)`
                  : "Dossier « Google Meet » introuvable dans votre Drive"}
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={scanning}
            onClick={() => void runScan()}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Rescanner
          </Button>
        </div>

        {scanError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
            {scanError}
          </div>
        )}

        {scanning ? (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-5">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
            <div className="space-y-3 lg:col-span-7">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          </div>
        ) : candidates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--go-border-strong)] p-8 text-center text-xs text-[var(--go-muted)]">
            <FolderOpen className="mx-auto mb-2 h-7 w-7 opacity-50" />
            <p className="font-semibold text-[var(--go-text)]">
              Aucun compte rendu Google Meet détecté
            </p>
            <p className="mt-1">
              Vérifiez que votre compte Google Workspace est connecté dans
              Paramètres et que vos réunions avec notes Gemini sont enregistrées
              dans le dossier Drive « Google Meet ».
            </p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left column: detected Meet docs */}
            <div className="max-h-[56vh] space-y-2 overflow-y-auto pr-1 lg:col-span-5">
              {candidates.map((c) => {
                const isSelected = c.docId === selectedDocId;
                return (
                  <button
                    key={c.docId}
                    type="button"
                    onClick={() => setSelectedDocId(c.docId)}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? "border-[var(--go-primary)] bg-[var(--go-primary-container)]/50"
                        : "border-[var(--go-border)] bg-[var(--go-surface)] hover:bg-[var(--go-surface-subtle)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="line-clamp-2 text-xs font-bold text-[var(--go-text)]">
                        {c.title}
                      </span>
                      {c.alreadyImported ? (
                        <Badge tone="success">Importé</Badge>
                      ) : (
                        <Badge tone="primary">Nouveau</Badge>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[var(--go-muted)]">
                      {formatDateFr(c.modifiedTime)}
                    </p>
                    {c.suggestedProjectLabel && (
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium text-[var(--go-text-secondary)]">
                          → {c.suggestedProjectLabel}
                        </span>
                        {c.matchConfidence > 0 && (
                          <span className="shrink-0 font-mono text-[var(--go-muted)]">
                            {c.matchConfidence}%
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Right column: preview + project picker + action checkboxes */}
            <div className="max-h-[56vh] space-y-4 overflow-y-auto rounded-2xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-4 lg:col-span-7">
              {!selectedCandidate ? (
                <p className="py-10 text-center text-xs text-[var(--go-muted)]">
                  Sélectionnez une réunion à gauche pour l&apos;analyser.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--go-border)] pb-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] text-[var(--go-muted)]">
                        {selectedCandidate.folderName}
                      </p>
                      <h3 className="mt-0.5 text-sm font-bold text-[var(--go-text)]">
                        {selectedCandidate.title}
                      </h3>
                      <a
                        href={selectedCandidate.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--go-primary)] hover:underline"
                      >
                        Ouvrir le Doc d&apos;origine
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    <div className="min-w-[200px]">
                      <label className="block text-[11px] font-semibold text-[var(--go-muted)]">
                        Projet cible
                      </label>
                      <select
                        value={
                          targetProjectByDoc[selectedCandidate.docId] ??
                          activeProjectId ??
                          ""
                        }
                        onChange={(e) =>
                          setTargetProjectByDoc((prev) => ({
                            ...prev,
                            [selectedCandidate.docId]: e.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--go-text)]"
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {previewLoading ? (
                    <div className="space-y-2.5 py-2">
                      <div className="flex items-center gap-2 text-xs text-[var(--go-muted)]">
                        <Sparkles className="h-3.5 w-3.5 animate-pulse text-[var(--go-primary)]" />
                        <span>
                          Lecture du Google Doc et extraction des décisions &amp;
                          actions...
                        </span>
                      </div>
                      <Skeleton className="h-16 w-full" />
                      <Skeleton className="h-24 w-full" />
                    </div>
                  ) : previewError ? (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                      {previewError}
                    </div>
                  ) : preview ? (
                    <div className="space-y-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold tracking-wide text-[var(--go-muted)] uppercase">
                          Résumé extrait
                        </span>
                        <Badge
                          tone={
                            preview.extractor === "gemini"
                              ? "primary"
                              : "neutral"
                          }
                        >
                          {preview.extractor === "gemini"
                            ? "Analysé par Gemini"
                            : "Extraction structurée"}
                        </Badge>
                      </div>

                      <p className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3 leading-relaxed text-[var(--go-text-secondary)]">
                        {preview.summary}
                      </p>

                      {preview.participants.length > 0 && (
                        <p className="text-[11px] text-[var(--go-muted)]">
                          <strong>Participants :</strong>{" "}
                          {preview.participants.join(", ")}
                        </p>
                      )}

                      {preview.keyDecisions.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="font-bold tracking-wide text-[var(--go-muted)] uppercase">
                            Décisions clés ({preview.keyDecisions.length})
                          </p>
                          <ul className="space-y-1 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3">
                            {preview.keyDecisions.map((d, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <span className="font-bold text-[var(--go-primary)]">
                                  •
                                </span>
                                <span className="text-[var(--go-text)]">{d}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 font-bold tracking-wide text-[var(--go-muted)] uppercase">
                            <ListChecks className="h-3.5 w-3.5" />
                            Actions à créer dans le Rétroplanning
                          </span>
                          <span className="font-mono text-[11px] text-[var(--go-muted)]">
                            {selectedActionIndexes.length}/
                            {preview.actionItems.length}
                          </span>
                        </div>

                        {preview.actionItems.length === 0 ? (
                          <p className="rounded-xl border border-dashed border-[var(--go-border)] p-3 text-[var(--go-muted)]">
                            Aucune action détectée dans ce document (le CR sera
                            tout de même archivé dans 02.3).
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {preview.actionItems.map((a, idx) => (
                              <label
                                key={idx}
                                className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-2.5"
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedActionIndexes.includes(idx)}
                                  disabled={selectedCandidate.alreadyImported}
                                  onChange={() => toggleAction(idx)}
                                  className="mt-0.5 accent-[var(--go-primary)]"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="font-medium text-[var(--go-text)]">
                                    {a.text}
                                  </p>
                                  {(a.owner || a.dueDate) && (
                                    <p className="mt-0.5 text-[11px] text-[var(--go-muted)]">
                                      {a.owner ? `Responsable : ${a.owner}` : ""}
                                      {a.owner && a.dueDate ? " · " : ""}
                                      {a.dueDate ? `Échéance : ${a.dueDate}` : ""}
                                    </p>
                                  )}
                                </div>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--go-border)] pt-3">
                        <span className="text-[11px] text-[var(--go-muted)]">
                          Copie structurée rangée dans{" "}
                          <span className="font-mono">02.3 Comptes Rendus</span>
                        </span>

                        {selectedCandidate.alreadyImported ? (
                          <Badge
                            tone="success"
                            icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          >
                            Déjà importé
                          </Badge>
                        ) : (
                          <Button
                            variant="primary"
                            size="md"
                            loading={importing}
                            onClick={() => void handleImport()}
                          >
                            Importer le CR
                            {selectedActionIndexes.length > 0
                              ? ` + ${selectedActionIndexes.length} tâche(s)`
                              : ""}
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
