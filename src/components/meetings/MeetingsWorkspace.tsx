"use client";

import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  ListChecks,
  Mic,
  Plus,
  Presentation,
  Search,
  Settings2,
  Sparkles,
  Users,
  Video,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GoogleMeetImportModal } from "@/components/meetings/GoogleMeetImportModal";
import { useShell } from "@/components/ShellContext";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { WorkspaceSmartChip } from "@/components/workspace/WorkspaceSmartChip";
import { fetchWithDedup, getTabCache } from "@/lib/client/tab-cache";
import { showToast } from "@/lib/toast";

interface ActionItemView {
  text: string;
  owner?: string | null;
  dueDate?: string | null;
}

interface MeetingNoteView {
  id: string;
  projectId: string;
  source: string;
  title: string;
  meetingDate: string;
  durationMinutes: number | null;
  participants: string[];
  summary: string;
  keyDecisions: string[];
  actionItems: ActionItemView[];
  convertedActionIndexes?: number[];
  rawTranscript: string | null;
  driveFileId: string | null;
  driveFileName: string | null;
  driveWebViewLink: string | null;
  driveFolderCode: string;
  status: string;
  createdAt: string;
}

interface KrispConfigView {
  webhookUrl: string;
  webhookUrlWithSecret: string;
  secret: string;
  googleConnected: boolean;
  stats: {
    totalMeetings: number;
    savedToDriveCount: number;
  };
}

interface DocPreviewData {
  documentId: string;
  title: string;
  paragraphs: string[];
  previewText: string;
  wordCount: number;
  webViewLink: string | null;
}

export function MeetingsWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryMeetingId = searchParams.get("meetingId");
  const { status: shellStatus, refreshShell } = useShell();
  const isSandbox = Boolean(shellStatus?.sandboxMode);
  const activeProject = shellStatus?.activeProject ?? null;
  const projectId = activeProject?.id ?? null;
  const projectLabel = activeProject
    ? `${activeProject.client} — ${activeProject.nomJeu} (CP ${activeProject.codeProjet})`
    : "";

  const [crFolderUrl, setCrFolderUrl] = useState<string | null>(null);
  const [meetings, setMeetings] = useState<MeetingNoteView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(queryMeetingId);
  const [searchQuery, setSearchQuery] = useState("");
  const [checkedActions, setCheckedActions] = useState<Record<string, number[]>>(
    {}
  );
  const [convertedMeetingIds, setConvertedMeetingIds] = useState<Set<string>>(
    () => new Set()
  );
  const [krispConfig, setKrispConfig] = useState<KrispConfigView | null>(null);
  const [loading, setLoading] = useState(true);

  const [setupOpen, setSetupOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [meetImportOpen, setMeetImportOpen] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [creatingTasks, setCreatingTasks] = useState(false);
  const [creatingDoc, setCreatingDoc] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  // Google Doc inline preview Modal
  const [docPreview, setDocPreview] = useState<DocPreviewData | null>(null);
  const [docPreviewLoading, setDocPreviewLoading] = useState(false);

  // Import form state
  const [rawPaste, setRawPaste] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formParticipants, setFormParticipants] = useState("");
  const [formSummary, setFormSummary] = useState("");
  const [formDecisions, setFormDecisions] = useState("");
  const [formActions, setFormActions] = useState("");
  const [formTranscript, setFormTranscript] = useState("");

  function handleSmartParsePaste() {
    const raw = rawPaste.trim();
    if (!raw) return;
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    if (!formTitle) {
      setFormTitle(lines[0].replace(/^#+\s*/, "").slice(0, 120));
    }
    const decisions: string[] = [];
    const actions: string[] = [];
    const summaryLines: string[] = [];
    let section: "summary" | "decisions" | "actions" = "summary";

    for (const line of lines.slice(1)) {
      if (/^(?:d[eé]cisions?|key\s*decisions?)/i.test(line)) {
        section = "decisions";
        continue;
      }
      if (/^(?:actions?|action\s*items?|next\s*steps?|prochaines?\s*[eé]tapes?|[àa]\s*faire)/i.test(line)) {
        section = "actions";
        continue;
      }
      if (/^(?:r[eé]sum[eé]|summary|overview)/i.test(line)) {
        section = "summary";
        continue;
      }
      const clean = line.replace(/^[-*•\[\]\sxX0-9.)]+\s*/, "").trim();
      if (!clean) continue;
      if (section === "decisions") decisions.push(clean);
      else if (section === "actions") actions.push(clean);
      else summaryLines.push(clean);
    }

    setFormSummary(summaryLines.join("\n") || raw.slice(0, 500));
    if (decisions.length > 0) setFormDecisions(decisions.join("\n"));
    if (actions.length > 0) setFormActions(actions.join("\n"));
    showToast("Notes Krisp analysées et pré-remplies !");
  }

  const loadData = useCallback(async () => {
    if (!projectId) {
      setMeetings([]);
      setLoading(false);
      return;
    }

    const cacheKey = `meetings:${projectId}`;
    type MeetingsBundle = {
      meetingsPayload: {
        crFolder: { url: string } | null;
        meetings: MeetingNoteView[];
      };
      krispConfig: KrispConfigView | null;
    };

    const cached = getTabCache<MeetingsBundle>(cacheKey);
    if (cached) {
      if (cached.krispConfig) setKrispConfig(cached.krispConfig);
      setCrFolderUrl(cached.meetingsPayload.crFolder?.url ?? null);
      setMeetings(cached.meetingsPayload.meetings);
      setSelectedId((prev) => {
        if (
          queryMeetingId &&
          cached.meetingsPayload.meetings.some((m) => m.id === queryMeetingId)
        ) {
          return queryMeetingId;
        }
        return prev && cached.meetingsPayload.meetings.some((m) => m.id === prev)
          ? prev
          : (cached.meetingsPayload.meetings[0]?.id ?? null);
      });
      setLoading(false);
    } else {
      setLoading(true);
    }

    try {
      const fresh = await fetchWithDedup<MeetingsBundle>(cacheKey, async () => {
        const [cfgRes, meetRes] = await Promise.all([
          fetch("/api/integrations/krisp/config", { cache: "no-store" }),
          fetch(`/api/projects/${projectId}/meetings`, { cache: "no-store" }),
        ]);
        const krispConfig = cfgRes.ok
          ? ((await cfgRes.json()) as KrispConfigView)
          : null;
        if (!meetRes.ok) return null;
        const meetingsPayload = (await meetRes.json()) as {
          crFolder: { url: string } | null;
          meetings: MeetingNoteView[];
        };
        return { meetingsPayload, krispConfig };
      });

      if (fresh) {
        if (fresh.krispConfig) setKrispConfig(fresh.krispConfig);
        const json = fresh.meetingsPayload;
        setCrFolderUrl(json.crFolder?.url ?? null);
        setMeetings(json.meetings);
        setSelectedId((prev) => {
          if (
            queryMeetingId &&
            json.meetings.some((m) => m.id === queryMeetingId)
          ) {
            return queryMeetingId;
          }
          return prev && json.meetings.some((m) => m.id === prev)
            ? prev
            : (json.meetings[0]?.id ?? null);
        });
      }
    } finally {
      setLoading(false);
    }
  }, [projectId, queryMeetingId]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadData();
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadData]);

  async function handleCopy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copié dans le presse-papiers.`);
    } catch {
      showToast("Copie impossible sur ce navigateur.", "error");
    }
  }

  async function handleSimulateKrisp() {
    if (!projectId) return;
    setSimulating(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/meetings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ simulate: true }),
      });
      const json = (await res.json()) as {
        meeting?: MeetingNoteView;
        savedToDrive?: boolean;
        error?: string;
      };
      if (!res.ok) {
        showToast(json.error ?? "Impossible de simuler le CR Krisp.", "error");
        return;
      }
      showToast(
        json.savedToDrive
          ? "CR Krisp enregistré dans Drive (02.3) + notification envoyée !"
          : "CR Krisp créé dans le hub + notification envoyée !"
      );
      await loadData();
      if (json.meeting?.id) setSelectedId(json.meeting.id);
      await refreshShell();
    } finally {
      setSimulating(false);
    }
  }

  async function handleManualImport(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId || !formTitle.trim() || !formSummary.trim()) return;
    setImporting(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/meetings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: formTitle.trim(),
          participants: formParticipants
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean),
          summary: formSummary.trim(),
          keyDecisions: formDecisions
            .split("\n")
            .map((d) => d.trim())
            .filter(Boolean),
          actionItems: formActions
            .split("\n")
            .map((a) => a.trim())
            .filter(Boolean),
          rawTranscript: formTranscript.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        meeting?: MeetingNoteView;
        savedToDrive?: boolean;
        error?: string;
      };
      if (!res.ok) {
        showToast(json.error ?? "Impossible d'importer ce CR.", "error");
        return;
      }
      showToast(
        json.savedToDrive
          ? "Compte rendu créé dans Drive (02.3) !"
          : "Compte rendu enregistré dans le hub !"
      );
      setFormTitle("");
      setFormParticipants("");
      setFormSummary("");
      setFormDecisions("");
      setFormActions("");
      setFormTranscript("");
      setImportOpen(false);
      await loadData();
      if (json.meeting?.id) setSelectedId(json.meeting.id);
      await refreshShell();
    } finally {
      setImporting(false);
    }
  }

  async function handlePreviewGoogleDoc(meeting: MeetingNoteView) {
    if (!projectId || !meeting.driveFileId) return;
    setDocPreviewLoading(true);
    setDocPreview({
      documentId: meeting.driveFileId,
      title: meeting.driveFileName || meeting.title,
      paragraphs: [],
      previewText: "",
      wordCount: 0,
      webViewLink: meeting.driveWebViewLink,
    });
    try {
      const res = await fetch(
        `/api/projects/${projectId}/docs?documentId=${encodeURIComponent(meeting.driveFileId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = (await res.json()) as { preview?: DocPreviewData };
        if (json.preview) {
          setDocPreview(json.preview);
        }
      }
    } finally {
      setDocPreviewLoading(false);
    }
  }

  async function handleCreateDocIn023(meeting: MeetingNoteView) {
    if (!projectId) return;
    setCreatingDoc(true);
    try {
      const paragraphs = [
        `Date : ${new Date(meeting.meetingDate).toLocaleDateString("fr-FR")}`,
        meeting.participants.length > 0
          ? `Participants : ${meeting.participants.join(", ")}`
          : "",
        `Résumé : ${meeting.summary}`,
        meeting.keyDecisions.length > 0
          ? `Décisions clés :\n${meeting.keyDecisions.map((d) => `• ${d}`).join("\n")}`
          : "",
        meeting.actionItems.length > 0
          ? `Actions :\n${meeting.actionItems.map((a) => `• ${a.text}${a.owner ? ` (${a.owner})` : ""}`).join("\n")}`
          : "",
      ].filter(Boolean);

      const res = await fetch(`/api/projects/${projectId}/docs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          folderCode: "002.3",
          title: `CR - ${meeting.title}`,
          paragraphs,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        document?: { documentId: string; title: string; webViewLink?: string };
        error?: string;
      };
      if (!res.ok || !json.document) {
        showToast(
          json.error ?? "Impossible de créer le Google Doc dans 02.3.",
          "error"
        );
        return;
      }
      showToast(`Google Doc créé dans 02.3 : « ${json.document.title} »`);
      await loadData();
      await refreshShell();
    } finally {
      setCreatingDoc(false);
    }
  }

  function handleSendToWeekly(meeting: MeetingNoteView) {
    showToast(`Préparation du Weekly depuis « ${meeting.title} »...`);
    router.push(`/weeklys?fromMeetingId=${encodeURIComponent(meeting.id)}`);
  }

  function getSelectedActionIndices(meeting: MeetingNoteView): number[] {
    const alreadyConverted = new Set(meeting.convertedActionIndexes ?? []);
    if (meeting.id in checkedActions) {
      return checkedActions[meeting.id].filter((i) => !alreadyConverted.has(i));
    }
    return meeting.actionItems
      .map((item, idx) =>
        alreadyConverted.has(idx) ||
        (item.owner ?? "").toLowerCase().includes("client")
          ? -1
          : idx
      )
      .filter((idx) => idx >= 0);
  }

  function toggleActionIndex(meeting: MeetingNoteView, idx: number) {
    const current = getSelectedActionIndices(meeting);
    const next = current.includes(idx)
      ? current.filter((i) => i !== idx)
      : [...current, idx];
    setCheckedActions((prev) => ({ ...prev, [meeting.id]: next }));
  }

  async function handleConvertActionsToTasks(meeting: MeetingNoteView) {
    const indices = getSelectedActionIndices(meeting);
    const chosenItems = indices
      .map((idx) => {
        const item = meeting.actionItems[idx];
        return item ? { ...item, index: idx } : null;
      })
      .filter((x): x is ActionItemView & { index: number } => Boolean(x));
    if (!projectId || chosenItems.length === 0) return;
    setCreatingTasks(true);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/meetings/${meeting.id}/create-tasks`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: chosenItems }),
        }
      );
      const json = (await res.json()) as {
        createdCount?: number;
        convertedActionIndexes?: number[];
        error?: string;
      };
      if (!res.ok) {
        showToast(json.error ?? "Impossible de créer les tâches.", "error");
        return;
      }
      const nextConverted = json.convertedActionIndexes ?? indices;
      setMeetings((prev) =>
        prev.map((m) =>
          m.id === meeting.id
            ? { ...m, convertedActionIndexes: nextConverted }
            : m
        )
      );
      setConvertedMeetingIds((prev) => new Set(prev).add(meeting.id));
      showToast(
        `${json.createdCount ?? 0} tâche(s) ajoutée(s) au rétroplanning !`
      );
      await refreshShell();
    } finally {
      setCreatingTasks(false);
    }
  }

  const filteredMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.participants.some((p) => p.toLowerCase().includes(q)) ||
        m.keyDecisions.some((d) => d.toLowerCase().includes(q))
    );
  }, [meetings, searchQuery]);

  const selectedMeeting =
    filteredMeetings.find((m) => m.id === selectedId) ??
    filteredMeetings[0] ??
    null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header (Indigo Primary CTA, Workspace Smart Chip 02.3) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
              Comptes rendus · Krisp &amp; Meet
            </h1>
            <Badge
              tone="success"
              icon={<Mic className="h-3 w-3" aria-hidden="true" />}
            >
              Auto-classement Drive 02.3 + Google Docs
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--go-muted)]">
            {projectLabel || "Sélectionnez un projet dans la barre latérale."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {crFolderUrl && (
            <WorkspaceSmartChip
              app="docs"
              label="Dossier 02.3"
              status="Drive Docs"
              tone="success"
              href={crFolderUrl}
              meta={{
                title: "02.3 Comptes Rendus (Google Docs)",
                description:
                  "Tous les CR Krisp & Google Meet convertis en Google Docs sont archivés automatiquement ici.",
              }}
            />
          )}

          <Button
            variant="tonal"
            size="md"
            onClick={() => setMeetImportOpen(true)}
            data-testid="google-meet-scan-btn"
            icon={<Video className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Scanner Google Meet
          </Button>

          <Button
            variant="secondary"
            size="md"
            onClick={() => setSetupOpen((v) => !v)}
            data-testid="krisp-setup-toggle"
            icon={<Settings2 className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Relier Krisp
          </Button>

          <Button
            variant="primary"
            size="md"
            disabled={!projectId}
            onClick={() => setImportOpen((v) => !v)}
            icon={
              importOpen ? (
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
          >
            Importer un CR
          </Button>
        </div>
      </div>

      {/* Collapsible Krisp Webhook Setup Guide */}
      {setupOpen && krispConfig && (
        <Card
          padding="md"
          data-testid="krisp-setup-panel"
          className="border-indigo-500/25"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-[var(--go-text)]">
                Connecter Krisp en automatique (Webhook / Zapier / Make)
              </h2>
              <p className="mt-0.5 text-xs text-[var(--go-muted)]">
                Dès qu&apos;une réunion se termine sur Krisp, le résumé est
                converti en Google Doc dans <strong>02.3 Comptes Rendus</strong>{" "}
                et déclenche une notification dans la cloche.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSetupOpen(false)}
              aria-label="Fermer la configuration Krisp"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--go-muted)] hover:bg-[var(--go-surface-subtle)] sm:h-7 sm:w-7"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="min-w-0 overflow-hidden rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3.5">
              <p className="text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                1. URL Webhook (prête à coller dans Krisp / Zapier / Make)
              </p>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-[var(--go-border)] bg-[var(--go-surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--go-text)]">
                  {krispConfig.webhookUrlWithSecret}
                </code>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void handleCopy(
                      krispConfig.webhookUrlWithSecret,
                      "Lien Webhook Krisp"
                    )
                  }
                  icon={<Copy className="h-3 w-3" aria-hidden="true" />}
                >
                  Copier
                </Button>
              </div>
            </div>

            <div className="min-w-0 overflow-hidden rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3.5">
              <p className="text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                2. Routage automatique &amp; test rapide
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--go-text-secondary)]">
                Mentionnez le <strong>client</strong>, le <strong>jeu</strong> ou
                le <strong>CP</strong> dans le titre Krisp : le Google Doc est
                rangé dans <code className="font-mono">02.3</code> et notifié.
              </p>
              <Button
                variant="primary"
                size="sm"
                disabled={!projectId || simulating}
                loading={simulating}
                onClick={() => void handleSimulateKrisp()}
                data-testid="krisp-simulate-btn"
                className="mt-2.5"
                icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {simulating
                  ? "Réception en cours..."
                  : "Simuler une réception Krisp"}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Manual Import Form */}
      {importOpen && (
        <Card padding="md">
          <form onSubmit={handleManualImport} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--go-text)]">
                Importer un compte rendu Krisp dans Drive (02.3)
              </h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label="Fermer l'import manuel"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--go-muted)] hover:bg-[var(--go-surface-subtle)] sm:h-7 sm:w-7"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-xl border border-indigo-500/25 bg-[var(--go-primary-container)]/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-[var(--go-primary-on-container)]">
                  Import express (1 clic) : collez vos notes brutes Krisp
                </label>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!rawPaste.trim()}
                  onClick={handleSmartParsePaste}
                  icon={<Sparkles className="h-3 w-3" aria-hidden="true" />}
                >
                  Analyser &amp; pré-remplir
                </Button>
              </div>
              <Textarea
                rows={2}
                value={rawPaste}
                onChange={(e) => setRawPaste(e.target.value)}
                placeholder="Collez ici tout le bloc Krisp (Titre, Résumé, Décisions, Actions)…"
                className="mt-2"
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <Input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Titre de la réunion (ex : Point Créa Semaine 48)"
              />
              <Input
                type="text"
                value={formParticipants}
                onChange={(e) => setFormParticipants(e.target.value)}
                placeholder="Participants séparés par virgule (ex : Hugo, Paul, Client)"
              />
            </div>

            <Textarea
              required
              rows={3}
              value={formSummary}
              onChange={(e) => setFormSummary(e.target.value)}
              placeholder="Collez ici le résumé Krisp..."
            />

            <div className="grid gap-3 md:grid-cols-2">
              <Textarea
                rows={3}
                value={formDecisions}
                onChange={(e) => setFormDecisions(e.target.value)}
                placeholder="Décisions clés (1 par ligne)"
              />
              <Textarea
                rows={3}
                value={formActions}
                onChange={(e) => setFormActions(e.target.value)}
                placeholder="Actions à suivre (1 par ligne)"
              />
            </div>

            <Textarea
              rows={2}
              value={formTranscript}
              onChange={(e) => setFormTranscript(e.target.value)}
              placeholder="Transcription complète (optionnel)"
            />

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setImportOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="primary" loading={importing}>
                {importing ? "Enregistrement..." : "Créer le Google Doc & notifier"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Main Split View: Meetings List (Left) + Structured CR Reader (Right) */}
      {loading ? (
        <Card padding="lg" className="space-y-3">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-24 w-full" />
        </Card>
      ) : meetings.length === 0 ? (
        <EmptyState
          icon={<Mic className="h-6 w-6 text-[var(--go-primary)]" aria-hidden="true" />}
          title="Aucun compte rendu Krisp reçu sur ce projet"
          description="Reliez votre webhook Krisp ou importez directement vos notes de réunion : chaque CR est classé dans le dossier Drive 02.3 Comptes Rendus."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button
                variant="primary"
                onClick={() => setImportOpen(true)}
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Importer un compte rendu
              </Button>
              {isSandbox && (
                <Button
                  variant="secondary"
                  disabled={!projectId || simulating}
                  loading={simulating}
                  onClick={() => void handleSimulateKrisp()}
                  icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Tester un CR Krisp (pilote)
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => setSetupOpen(true)}
                icon={<Settings2 className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Voir le lien Webhook
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* List (4 cols) */}
          <Card padding="none" className="min-w-0 overflow-hidden lg:col-span-4">
            <div className="space-y-2 border-b border-[var(--go-border)] px-4 py-3">
              <p className="text-xs font-bold text-[var(--go-text)]">
                Réunions enregistrées{" "}
                <span className="font-mono font-normal tabular-nums text-[var(--go-muted)]">
                  ({filteredMeetings.length})
                </span>
              </p>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--go-muted)]"
                  aria-hidden="true"
                />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher dans les CR..."
                  aria-label="Rechercher dans les comptes rendus"
                  className="pl-8"
                />
              </div>
            </div>
            <div className="max-h-[600px] divide-y divide-[var(--go-border)] overflow-y-auto">
              {filteredMeetings.map((m) => {
                const active = selectedMeeting?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(m.id);
                      setShowTranscript(false);
                    }}
                    className={`w-full px-4 py-3.5 text-left transition-colors ${
                      active
                        ? "bg-[var(--go-primary-container)]/60"
                        : "hover:bg-[var(--go-surface-subtle)]/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs font-semibold ${
                          active
                            ? "text-[var(--go-primary-on-container)]"
                            : "text-[var(--go-text)]"
                        }`}
                      >
                        {m.title}
                      </p>
                      {m.status === "SAVED_TO_DRIVE" && (
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--go-success)]"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="go-tabular mt-1.5 flex items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                      <span>
                        {new Date(m.meetingDate).toLocaleDateString("fr-FR", {
                          day: "2-digit",
                          month: "short",
                        })}
                      </span>
                      {m.durationMinutes && <span>· {m.durationMinutes} min</span>}
                      {m.actionItems.length > 0 && (
                        <span>· {m.actionItems.length} action(s)</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Reader (8 cols) */}
          {selectedMeeting && (
            <Card padding="lg" className="min-w-0 space-y-5 lg:col-span-8">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--go-border)] pb-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={
                        selectedMeeting.status === "SAVED_TO_DRIVE"
                          ? "success"
                          : "neutral"
                      }
                      icon={<FileText className="h-3 w-3" aria-hidden="true" />}
                    >
                      {selectedMeeting.status === "SAVED_TO_DRIVE"
                        ? "Classé dans Drive (02.3)"
                        : "Enregistré dans le hub"}
                    </Badge>
                    <span className="go-tabular inline-flex items-center gap-1 font-mono text-xs tabular-nums text-[var(--go-muted)]">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {new Date(selectedMeeting.meetingDate).toLocaleDateString(
                        "fr-FR",
                        { day: "2-digit", month: "long", year: "numeric" }
                      )}
                      {selectedMeeting.durationMinutes
                        ? ` · ${selectedMeeting.durationMinutes} min`
                        : ""}
                    </span>
                  </div>
                  <h2 className="mt-2 text-lg font-bold text-[var(--go-text)]">
                    {selectedMeeting.title}
                  </h2>
                  {selectedMeeting.participants.length > 0 && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--go-muted)]">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {selectedMeeting.participants.join(", ")}
                    </p>
                  )}
                </div>

                {/* Contextual Google Docs + Weekly Handoff Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  {selectedMeeting.driveFileId ? (
                    <>
                      <Button
                        variant="tonal"
                        size="sm"
                        onClick={() =>
                          void handlePreviewGoogleDoc(selectedMeeting)
                        }
                        icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        Aperçu Google Doc
                      </Button>
                      {selectedMeeting.driveWebViewLink && (
                        <a
                          href={selectedMeeting.driveWebViewLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)] sm:min-h-8"
                        >
                          Ouvrir Docs
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!projectId || creatingDoc}
                      loading={creatingDoc}
                      onClick={() => void handleCreateDocIn023(selectedMeeting)}
                      icon={<FolderOpen className="h-3.5 w-3.5 text-[var(--go-primary)]" aria-hidden="true" />}
                    >
                      Créer Google Doc (02.3)
                    </Button>
                  )}

                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleSendToWeekly(selectedMeeting)}
                    icon={<Presentation className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Préparer Weekly
                  </Button>
                </div>
              </div>

              {/* Summary */}
              <div>
                <h3 className="text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                  Résumé exécutif
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--go-text-secondary)]">
                  {selectedMeeting.summary}
                </p>
              </div>

              {/* Decisions */}
              {selectedMeeting.keyDecisions.length > 0 && (
                <div>
                  <h3 className="text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                    Décisions clés
                  </h3>
                  <ul className="mt-2 space-y-1.5">
                    {selectedMeeting.keyDecisions.map((d, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-xs text-[var(--go-text-secondary)]"
                      >
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--go-success)]"
                          aria-hidden="true"
                        />
                        <span>{d}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Action Items + Selective 1-Click to Tasks */}
              {selectedMeeting.actionItems.length > 0 &&
                (() => {
                  const persistedConverted = new Set(
                    selectedMeeting.convertedActionIndexes ?? []
                  );
                  const allConverted =
                    persistedConverted.size >=
                      selectedMeeting.actionItems.length ||
                    convertedMeetingIds.has(selectedMeeting.id);
                  const chosenIdx = getSelectedActionIndices(selectedMeeting);
                  return (
                    <div className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-bold tracking-wider text-[var(--go-primary)] uppercase">
                          Actions détectées ({chosenIdx.length}/
                          {selectedMeeting.actionItems.length} à créer)
                        </h3>
                        {allConverted && chosenIdx.length === 0 ? (
                          <div className="flex items-center gap-2">
                            <Badge
                              tone="success"
                              icon={
                                <CheckCircle2
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              }
                            >
                              Ajoutées au rétroplanning
                            </Badge>
                            <Link
                              href="/retroplanning"
                              className="text-xs font-semibold text-[var(--go-primary)] hover:underline"
                            >
                              Ouvrir le planning →
                            </Link>
                          </div>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={creatingTasks || chosenIdx.length === 0}
                            loading={creatingTasks}
                            onClick={() =>
                              void handleConvertActionsToTasks(selectedMeeting)
                            }
                            data-testid="krisp-create-tasks-btn"
                            icon={
                              <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                            }
                          >
                            {creatingTasks
                              ? "Ajout..."
                              : `Ajouter (${chosenIdx.length}) au rétroplanning`}
                          </Button>
                        )}
                      </div>
                      <ul className="mt-3 divide-y divide-[var(--go-border)]">
                        {selectedMeeting.actionItems.map((a, idx) => {
                          const isItemConverted = persistedConverted.has(idx);
                          const checked =
                            isItemConverted || chosenIdx.includes(idx);
                          return (
                            <li
                              key={idx}
                              className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                            >
                              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 sm:min-h-6">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={isItemConverted}
                                  onChange={() =>
                                    toggleActionIndex(selectedMeeting, idx)
                                  }
                                  className="h-4 w-4 accent-indigo-600"
                                />
                                <span
                                  className={`font-medium ${
                                    isItemConverted
                                      ? "text-[var(--go-muted)] line-through"
                                      : "text-[var(--go-text)]"
                                  }`}
                                >
                                  {a.text}
                                </span>
                                {isItemConverted && (
                                  <Badge tone="success">Créée</Badge>
                                )}
                              </label>
                              <div className="flex items-center gap-2 text-[11px] text-[var(--go-muted)]">
                                {a.owner && (
                                  <Badge tone="neutral">{a.owner}</Badge>
                                )}
                                {a.dueDate && (
                                  <span className="go-tabular font-mono tabular-nums">
                                    {a.dueDate}
                                  </span>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })()}

              {/* Collapsible Transcript */}
              {selectedMeeting.rawTranscript && (
                <div className="border-t border-[var(--go-border)] pt-3">
                  <button
                    type="button"
                    onClick={() => setShowTranscript((v) => !v)}
                    className="min-h-11 text-xs font-semibold text-[var(--go-muted)] hover:text-[var(--go-primary)] sm:min-h-7"
                  >
                    {showTranscript
                      ? "Masquer la transcription Krisp"
                      : "Afficher la transcription complète"}
                  </button>
                  {showTranscript && (
                    <pre className="mt-2.5 max-h-60 overflow-y-auto rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3.5 font-sans text-xs leading-relaxed whitespace-pre-wrap text-[var(--go-text-secondary)]">
                      {selectedMeeting.rawTranscript}
                    </pre>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* Inline Google Doc Reader Modal */}
      <Modal
        open={Boolean(docPreview)}
        onClose={() => setDocPreview(null)}
        ariaLabel={docPreview?.title ?? "Aperçu Google Doc"}
        maxWidthClass="max-w-2xl"
      >
        {docPreview && (
          <div className="space-y-4 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--go-border)] pb-3">
              <div className="min-w-0">
                <Badge tone="primary">Google Docs · 02.3</Badge>
                <h3 className="mt-1.5 truncate text-base font-bold text-[var(--go-text)]">
                  {docPreview.title}
                </h3>
                {docPreview.wordCount > 0 && (
                  <p className="go-tabular mt-0.5 font-mono text-xs tabular-nums text-[var(--go-muted)]">
                    {docPreview.wordCount} mots
                  </p>
                )}
              </div>
              {docPreview.webViewLink && (
                <a
                  href={docPreview.webViewLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[var(--go-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 sm:min-h-8"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Ouvrir Docs
                </a>
              )}
            </div>

            {docPreviewLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-4/6" />
              </div>
            ) : docPreview.paragraphs.length > 0 ? (
              <div className="max-h-72 space-y-2.5 overflow-y-auto rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-4 text-xs leading-relaxed text-[var(--go-text-secondary)]">
                {docPreview.paragraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--go-muted)]">
                {docPreview.previewText ||
                  "Document Google Docs disponible dans le dossier 02.3."}
              </p>
            )}

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setDocPreview(null)}>
                Fermer
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <GoogleMeetImportModal
        open={meetImportOpen}
        onClose={() => setMeetImportOpen(false)}
        activeProjectId={projectId}
        onImported={async (targetProjId, meetingId) => {
          if (targetProjId === projectId) {
            setSelectedId(meetingId);
            await loadData();
          }
          await refreshShell();
        }}
      />
    </div>
  );
}
