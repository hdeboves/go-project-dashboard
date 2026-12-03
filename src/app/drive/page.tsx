"use client";

import {
  AlertTriangle,
  ExternalLink,
  Eye,
  FileDown,
  FileText,
  Folder,
  FolderOpen,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  UploadCloud,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShell } from "@/components/ShellContext";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PdfPreviewModal,
  Skeleton,
  Tabs,
} from "@/components/ui";
import { WorkspaceSmartChip } from "@/components/workspace/WorkspaceSmartChip";
import {
  fetchWithDedup,
  getTabCache,
  setTabCache,
} from "@/lib/client/tab-cache";
import { showToast } from "@/lib/toast";

interface DriveNodeRow {
  id: string;
  code: string;
  name: string;
  driveFileId: string | null;
  isFolder: boolean;
  mimeType: string | null;
  isExtEligible: boolean;
  extMirrorFileId: string | null;
  lastSyncedAt: string | null;
  isRetroplanningLocked: boolean;
  policy: {
    syncMode: "INTERNAL_ONLY" | "NO_PERMANENT_EXT_SYNC" | "SYNCABLE_ON_VALIDATION";
    extMirrorCode: string | null;
  };
  syncStatus: {
    validationStatus: "BROUILLON_INTERNE" | "EN_REVUE" | "VALIDE_CLIENT";
    driftDetected: boolean;
    allowPermanentExtSync: boolean;
    lastExtSyncAt: string | null;
  } | null;
}

interface DriveFolderFile {
  id: string;
  name: string;
  mimeType: string;
  nodeCode: string;
  folderId: string;
  webViewLink: string | null;
  previewUrl: string | null;
  modifiedTime?: string | null;
  isRetroplanningLocked: boolean;
  isProdImmutable: boolean;
}

interface DocPreviewPayload {
  documentId: string;
  title: string;
  paragraphs: string[];
  previewText: string;
  wordCount: number;
  webViewLink: string | null;
}

const CATEGORY_TABS = [
  { id: "ALL", label: "Tous" },
  { id: "001", label: "01. Budget" },
  { id: "002", label: "02. Pilotage" },
  { id: "003", label: "03. Présentations" },
  { id: "004", label: "04. Production" },
  { id: "005", label: "05. Admin" },
  { id: "006", label: "06. Reporting" },
];

function formatDisplayDriveCode(code: string): string {
  return code.replace(/^0(0[1-9])/, "$1");
}

export default function DrivePage() {
  const { status: shellStatus, refreshShell } = useShell();
  const activeProject = shellStatus?.activeProject ?? null;
  const projectId = activeProject?.id ?? null;
  const projectLabel = activeProject
    ? `${activeProject.client} — ${activeProject.nomJeu} (CP ${activeProject.codeProjet})`
    : "";

  const [nodes, setNodes] = useState<DriveNodeRow[]>([]);
  const [driftCount, setDriftCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "VALIDE_CLIENT" | "DRIFT" | "SHARED"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Selected folder live files (Zone 2)
  const [folderFiles, setFolderFiles] = useState<DriveFolderFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Inline Previews
  const [pdfPreview, setPdfPreview] = useState<{
    title: string;
    previewUrl: string;
    driveUrl?: string | null;
  } | null>(null);
  const [docPreview, setDocPreview] = useState<DocPreviewPayload | null>(null);
  const [docPreviewLoading, setDocPreviewLoading] = useState(false);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportConfirmChecked, setExportConfirmChecked] = useState(false);
  const [exportingOnce, setExportingOnce] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadDriveTree = useCallback(
    async (refresh = false) => {
      if (!projectId) {
        setNodes([]);
        setDriftCount(0);
        setLoading(false);
        return;
      }

      const cacheKey = `drive:${projectId}`;
      type DrivePayload = {
        nodes: DriveNodeRow[];
        driftCount: number;
        error?: string;
      };

      const cached = !refresh ? getTabCache<DrivePayload>(cacheKey) : null;
      if (cached) {
        setNodes(cached.nodes);
        setDriftCount(cached.driftCount);
        setSelectedNodeId((prev) => {
          if (prev && cached.nodes.some((n) => n.id === prev)) return prev;
          const preferred =
            cached.nodes.find((n) => !n.code.startsWith("EXT.") && n.code === "002.3") ??
            cached.nodes.find((n) => !n.code.startsWith("EXT.") && n.code === "001.3") ??
            cached.nodes.find((n) => !n.code.startsWith("EXT."));
          return preferred?.id ?? null;
        });
        setLoading(false);
      } else {
        setLoading(true);
      }

      try {
        let json: DrivePayload | null = null;
        if (!refresh) {
          json = await fetchWithDedup<DrivePayload>(cacheKey, async () => {
            const res = await fetch(`/api/projects/${projectId}/drive`, {
              cache: "no-store",
            });
            if (!res.ok) return null;
            return (await res.json()) as DrivePayload;
          });
        } else {
          const res = await fetch(`/api/projects/${projectId}/drive?refresh=1`, {
            cache: "no-store",
          });
          if (res.ok) {
            json = (await res.json()) as DrivePayload;
            setTabCache(cacheKey, json);
          } else {
            const err = (await res.json().catch(() => ({}))) as {
              error?: string;
            };
            setFeedback({
              type: "error",
              text: err.error ?? "Impossible de charger les dossiers Drive.",
            });
            return;
          }
        }

        if (json) {
          setNodes(json.nodes);
          setDriftCount(json.driftCount);
          setSelectedNodeId((prev) => {
            if (prev && json.nodes.some((n) => n.id === prev)) return prev;
            const preferred =
              json.nodes.find((n) => !n.code.startsWith("EXT.") && n.code === "002.3") ??
              json.nodes.find((n) => !n.code.startsWith("EXT.") && n.code === "001.3") ??
              json.nodes.find((n) => !n.code.startsWith("EXT."));
            return preferred?.id ?? null;
          });
        } else if (!cached) {
          setFeedback({
            type: "error",
            text: "Impossible de charger les dossiers Drive.",
          });
        }
      } finally {
        setLoading(false);
      }
    },
    [projectId]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadDriveTree(false);
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadDriveTree]);

  const internalNodes = useMemo(
    () => nodes.filter((n) => !n.code.startsWith("EXT.")),
    [nodes]
  );
  const extNodes = useMemo(
    () => nodes.filter((n) => n.code.startsWith("EXT.")),
    [nodes]
  );

  const selectedNode = useMemo(
    () =>
      internalNodes.find((n) => n.id === selectedNodeId) ??
      internalNodes[0] ??
      null,
    [internalNodes, selectedNodeId]
  );

  const loadSelectedFolderFiles = useCallback(
    async (pid: string, nodeCode: string) => {
      setFilesLoading(true);
      try {
        const res = await fetch(
          `/api/projects/${pid}/drive/files?nodeCode=${encodeURIComponent(nodeCode)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const json = (await res.json()) as { files?: DriveFolderFile[] };
          setFolderFiles(json.files ?? []);
        } else {
          setFolderFiles([]);
        }
      } catch {
        setFolderFiles([]);
      } finally {
        setFilesLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    const pid = projectId;
    const code = selectedNode?.code ?? null;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      if (!pid || !code) {
        setFolderFiles([]);
        return;
      }
      await loadSelectedFolderFiles(pid, code);
    };
    void init();
    return () => {
      active = false;
    };
  }, [projectId, selectedNode?.code, loadSelectedFolderFiles]);

  async function handleUploadToSelectedNode(file: File) {
    if (!projectId || !selectedNode) return;
    setUploadingFile(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("nodeCode", selectedNode.code);
      const res = await fetch(`/api/projects/${projectId}/drive/files`, {
        method: "POST",
        body: formData,
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = json.error ?? "Impossible de déposer ce fichier dans Drive.";
        setFeedback({ type: "error", text: msg });
        showToast(msg, "error");
        return;
      }
      showToast(`Fichier « ${file.name} » déposé dans ${formatDisplayDriveCode(selectedNode.code)}.`);
      await loadSelectedFolderFiles(projectId, selectedNode.code);
      await loadDriveTree(false);
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleOpenDocPreview(docId: string, title: string) {
    if (!projectId) return;
    setDocPreviewLoading(true);
    setDocPreview({
      documentId: docId,
      title,
      paragraphs: [],
      previewText: "",
      wordCount: 0,
      webViewLink: null,
    });
    try {
      const res = await fetch(
        `/api/projects/${projectId}/docs?documentId=${encodeURIComponent(docId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = (await res.json()) as { preview?: DocPreviewPayload };
        if (json.preview) {
          setDocPreview(json.preview);
        }
      }
    } finally {
      setDocPreviewLoading(false);
    }
  }

  async function handleStatusChange(
    nodeId: string,
    validationStatus: "BROUILLON_INTERNE" | "EN_REVUE" | "VALIDE_CLIENT"
  ) {
    if (!projectId) return;
    setFeedback(null);
    const res = await fetch(`/api/projects/${projectId}/drive/nodes/${nodeId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ validationStatus }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setFeedback({
        type: "error",
        text: json.error ?? "Impossible de modifier ce statut.",
      });
    } else {
      showToast("Statut du dossier mis à jour.");
      await loadDriveTree(false);
      await refreshShell();
    }
  }

  async function handleSyncExt() {
    if (!projectId) return;
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/drive/sync-ext`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as {
        error?: string;
        syncedCount?: number;
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Échec de la publication vers l'espace client.",
        });
      } else {
        const msg = `Espace client mis à jour (${json.syncedCount ?? 0} élément(s) validé(s)). Le planning actif reste privé.`;
        setFeedback({ type: "success", text: msg });
        showToast(msg);
        await loadDriveTree(false);
        await refreshShell();
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleExportOnce() {
    if (!projectId) return;
    setExportingOnce(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/retroplanning/export-once`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            explicitManualExportConfirm: exportConfirmChecked,
          }),
        }
      );
      const json = (await res.json()) as {
        error?: string;
        exportedFileName?: string;
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Impossible d'exporter le PDF.",
        });
      } else {
        const msg = `PDF déposé dans l'espace client : ${json.exportedFileName}.`;
        setFeedback({ type: "success", text: msg });
        showToast(msg);
        setExportModalOpen(false);
        setExportConfirmChecked(false);
      }
    } finally {
      setExportingOnce(false);
    }
  }

  const publishableCount = useMemo(
    () =>
      internalNodes.filter(
        (n) =>
          n.policy.syncMode === "SYNCABLE_ON_VALIDATION" &&
          (n.syncStatus?.validationStatus === "VALIDE_CLIENT" ||
            n.syncStatus?.driftDetected)
      ).length,
    [internalNodes]
  );

  const filteredInternalNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return internalNodes.filter((n) => {
      if (activeCategory !== "ALL" && !n.code.startsWith(activeCategory)) {
        return false;
      }
      if (
        statusFilter === "VALIDE_CLIENT" &&
        n.syncStatus?.validationStatus !== "VALIDE_CLIENT"
      ) {
        return false;
      }
      if (statusFilter === "DRIFT" && !n.syncStatus?.driftDetected) {
        return false;
      }
      if (statusFilter === "SHARED" && !n.extMirrorFileId) {
        return false;
      }
      if (
        q &&
        !n.name.toLowerCase().includes(q) &&
        !n.code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [internalNodes, activeCategory, statusFilter, searchQuery]);

  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      {/* Header with explicit R4 guards (VERROU 02.1 + PROD IMMUABLE) */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
              Fichiers Drive
            </h1>
            <Badge
              tone="neutral"
              data-testid="retroplanning-lock-banner"
              icon={<Lock className="h-3 w-3" aria-hidden="true" />}
              title="Votre rétroplanning actif (02.1) n'est jamais synchronisé en continu vers [EXT]. Utilisez Export PDF planning pour une copie figée."
            >
              VERROU 02.1 · Jamais synchro [EXT]
            </Badge>
            <Badge
              tone="success"
              icon={<ShieldCheck className="h-3 w-3" aria-hidden="true" />}
            >
              PROD IMMUABLE
            </Badge>
            {driftCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === "DRIFT" ? "ALL" : "DRIFT"))
                }
                className="inline-flex min-h-11 items-center gap-1 rounded-full bg-[var(--go-warning-container)] px-3 py-1 text-[11px] font-semibold tabular-nums text-[var(--go-warning)] hover:brightness-95 sm:min-h-7"
              >
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {driftCount} à republier
              </button>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--go-muted)]">
            {projectLabel || "Sélectionnez un projet dans la barre latérale."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeProject?.driveInternalRootId && (
            <WorkspaceSmartChip
              app="drive"
              label="Drive [INT]"
              status="Ouvrir"
              tone="success"
              href={`https://drive.google.com/drive/folders/${activeProject.driveInternalRootId}`}
            />
          )}

          <Button
            variant="secondary"
            size="md"
            disabled={!projectId || loading}
            onClick={() => void loadDriveTree(true)}
            icon={
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            }
          >
            Actualiser
          </Button>

          <Button
            variant="secondary"
            size="md"
            disabled={!projectId}
            onClick={() => setExportModalOpen(true)}
            data-testid="open-export-once-modal-btn"
            icon={<FileDown className="h-3.5 w-3.5 text-[var(--go-primary)]" aria-hidden="true" />}
          >
            Export PDF planning
          </Button>

          <Button
            variant="primary"
            size="md"
            disabled={!projectId || syncing}
            loading={syncing}
            onClick={() => void handleSyncExt()}
            data-testid="sync-ext-btn"
            title="Copie uniquement les dossiers marqués « Validé client » vers le Drive client (aucun e-mail envoyé, budget et planning toujours privés)."
            icon={<UploadCloud className="h-4 w-4" aria-hidden="true" />}
          >
            {syncing
              ? "Publication..."
              : publishableCount > 0
                ? `Publier vers le client (${publishableCount})`
                : "Publier vers le client"}
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="drive-feedback"
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "success"
              ? "border-emerald-500/30 bg-[var(--go-success-container)] text-[var(--go-success)]"
              : "border-rose-500/30 bg-[var(--go-danger-container)] text-[var(--go-danger)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 3-ZONE GOOGLE DRIVE SPLIT EXPLORER */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* ZONE 1 (Left/Center 5 cols): 01..06 Internal Tree */}
        <Card padding="none" className="min-w-0 overflow-hidden lg:col-span-5">
          <div className="space-y-3 border-b border-[var(--go-border)] px-4 pt-4 pb-3 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[var(--go-text)]">
                  Arborescence interne{" "}
                  <span className="font-mono font-normal tabular-nums text-[var(--go-muted)]">
                    ({filteredInternalNodes.length})
                  </span>
                </h2>
                <p className="text-xs text-[var(--go-muted)]">
                  Cliquez sur un dossier pour voir ses fichiers et son statut.
                </p>
              </div>
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--go-muted)]"
                aria-hidden="true"
              />
              <Input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrer un dossier (01..06)..."
                aria-label="Filtrer un dossier"
                className="pl-8"
              />
            </div>

            <Tabs
              variant="underline"
              ariaLabel="Catégories Drive"
              value={activeCategory}
              onChange={setActiveCategory}
              items={CATEGORY_TABS}
              className="overflow-x-auto pb-0"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: "Tous" },
                  { id: "VALIDE_CLIENT", label: "Validés" },
                  { id: "DRIFT", label: "À republier" },
                  { id: "SHARED", label: "Partagés" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`min-h-11 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors sm:min-h-7 ${
                    statusFilter === st.id
                      ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                      : "text-[var(--go-muted)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5 p-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : filteredInternalNodes.length === 0 ? (
            <EmptyState
              compact
              icon={<FolderOpen className="h-5 w-5" aria-hidden="true" />}
              title="Aucun dossier correspondant"
              description="Ajustez vos filtres ou actualisez la synchronisation Drive."
            />
          ) : (
            <div className="max-h-[580px] divide-y divide-[var(--go-border)] overflow-y-auto">
              {filteredInternalNodes.map((node) => {
                const isInternalOnly = node.policy.syncMode === "INTERNAL_ONLY";
                const isRetroLocked = node.isRetroplanningLocked;
                const depth = Math.max(0, node.code.split(".").length - 1);
                const isRoot = depth === 0;
                const isSelected = selectedNode?.id === node.id;

                return (
                  <div
                    key={node.id}
                    data-testid={`drive-node-${node.code}`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className={`flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs transition-colors sm:flex-nowrap ${
                      isSelected
                        ? "bg-[var(--go-primary-container)]/70"
                        : isRoot
                          ? "bg-[var(--go-surface-subtle)]/70"
                          : "hover:bg-[var(--go-surface-subtle)]/50"
                    }`}
                  >
                    <div
                      className={`flex min-w-0 flex-1 items-center gap-2 ${
                        depth === 1
                          ? "border-l-2 border-[var(--go-border-strong)] pl-4"
                          : depth >= 2
                            ? "border-l-2 border-[var(--go-border)] pl-8"
                            : ""
                      }`}
                    >
                      <Folder
                        className={`h-4 w-4 shrink-0 ${
                          isRetroLocked
                            ? "text-[var(--go-muted)]"
                            : node.extMirrorFileId
                              ? "text-[var(--go-success)]"
                              : isInternalOnly
                                ? "text-[var(--go-muted)]"
                                : "text-[var(--go-primary)]"
                        }`}
                        aria-hidden="true"
                      />
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                        {formatDisplayDriveCode(node.code)}
                      </span>
                      <span
                        title={node.name}
                        className={`truncate ${
                          isRoot || isSelected
                            ? "font-semibold text-[var(--go-text)]"
                            : "font-medium text-[var(--go-text-secondary)]"
                        }`}
                      >
                        {node.name}
                      </span>
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isRetroLocked ? (
                        <Badge
                          tone="neutral"
                          icon={<Lock className="h-3 w-3" aria-hidden="true" />}
                        >
                          VERROU 02.1
                        </Badge>
                      ) : isInternalOnly ? (
                        <Badge
                          tone="neutral"
                          icon={<Lock className="h-3 w-3" aria-hidden="true" />}
                        >
                          Privé
                        </Badge>
                      ) : (
                        <select
                          aria-label={`Statut de validation ${node.name}`}
                          value={
                            node.syncStatus?.validationStatus ??
                            "BROUILLON_INTERNE"
                          }
                          onChange={(e) =>
                            void handleStatusChange(
                              node.id,
                              e.target.value as
                                | "BROUILLON_INTERNE"
                                | "EN_REVUE"
                                | "VALIDE_CLIENT"
                            )
                          }
                          className="min-h-11 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2 py-1 text-[11px] font-medium text-[var(--go-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)] sm:min-h-7"
                        >
                          <option value="BROUILLON_INTERNE">Brouillon</option>
                          <option value="EN_REVUE">En relecture</option>
                          <option value="VALIDE_CLIENT">Validé client</option>
                        </select>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* ZONE 2 (Center 4 cols): Selected Folder Files, Direct Upload & Inline Preview */}
        <Card padding="md" className="min-w-0 space-y-4 lg:col-span-4">
          {selectedNode ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--go-border)] pb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="primary" className="font-mono">
                      {formatDisplayDriveCode(selectedNode.code)}
                    </Badge>
                    {selectedNode.isRetroplanningLocked && (
                      <Badge
                        tone="neutral"
                        icon={<Lock className="h-3 w-3" aria-hidden="true" />}
                      >
                        VERROU 02.1
                      </Badge>
                    )}
                    {selectedNode.syncStatus?.driftDetected && (
                      <Badge tone="warning">À republier</Badge>
                    )}
                    {selectedNode.extMirrorFileId && (
                      <Badge tone="success">Partagé [EXT]</Badge>
                    )}
                  </div>
                  <h2 className="mt-1.5 truncate text-sm font-bold text-[var(--go-text)]">
                    {selectedNode.name}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedNode.driveFileId && (
                    <a
                      href={
                        selectedNode.isFolder
                          ? `https://drive.google.com/drive/folders/${selectedNode.driveFileId}`
                          : `https://drive.google.com/file/d/${selectedNode.driveFileId}/view`
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)] sm:min-h-8"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Drive
                    </a>
                  )}
                  <input
                    ref={uploadInputRef}
                    type="file"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleUploadToSelectedNode(file);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    variant="tonal"
                    size="sm"
                    disabled={!projectId || !selectedNode.driveFileId || uploadingFile}
                    loading={uploadingFile}
                    onClick={() => uploadInputRef.current?.click()}
                    icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Déposer
                  </Button>
                </div>
              </div>

              {selectedNode.policy.extMirrorCode && (
                <div className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] px-3 py-2 text-xs text-[var(--go-text-secondary)]">
                  Miroir client cible :{" "}
                  <code className="font-mono font-semibold text-[var(--go-text)]">
                    {selectedNode.policy.extMirrorCode}
                  </code>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                    Fichiers du dossier ({folderFiles.length})
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      projectId &&
                      void loadSelectedFolderFiles(projectId, selectedNode.code)
                    }
                    className="min-h-11 px-2 text-[11px] font-semibold text-[var(--go-primary)] hover:underline sm:min-h-6"
                  >
                    Recharger
                  </button>
                </div>

                {filesLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                ) : folderFiles.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<FileText className="h-5 w-5" aria-hidden="true" />}
                    title="Dossier vide ou non synchronisé"
                    description="Déposez un fichier directement ici ou ouvrez le dossier dans Google Drive."
                  />
                ) : (
                  <div className="max-h-[420px] space-y-2 overflow-y-auto">
                    {folderFiles.map((file) => {
                      const isPdf = file.mimeType.includes("pdf");
                      const isDoc =
                        file.mimeType ===
                        "application/vnd.google-apps.document";
                      return (
                        <div
                          key={file.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[var(--go-text)]">
                              {file.name}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {file.isProdImmutable && (
                                <Badge tone="success">PROD IMMUABLE</Badge>
                              )}
                              {file.isRetroplanningLocked && (
                                <Badge tone="neutral">VERROU 02.1</Badge>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {isPdf && file.previewUrl && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  setPdfPreview({
                                    title: file.name,
                                    previewUrl: file.previewUrl!,
                                    driveUrl: file.webViewLink,
                                  })
                                }
                                icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                              >
                                PDF
                              </Button>
                            )}
                            {isDoc && (
                              <Button
                                variant="tonal"
                                size="sm"
                                onClick={() =>
                                  void handleOpenDocPreview(file.id, file.name)
                                }
                                icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                              >
                                Lire
                              </Button>
                            )}
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Ouvrir ${file.name} dans Drive`}
                                className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-muted)] hover:text-[var(--go-text)] sm:h-8 sm:w-8"
                              >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <EmptyState
              compact
              icon={<Folder className="h-5 w-5" aria-hidden="true" />}
              title="Sélectionnez un dossier"
              description="Choisissez un nœud de l'arborescence interne à gauche pour inspecter ses fichiers."
            />
          )}
        </Card>

        {/* ZONE 3 (Right 3 cols): Client Space [EXT] Mirror Tree */}
        <Card
          padding="md"
          className="min-w-0 self-start lg:sticky lg:top-16 lg:col-span-3"
        >
          <div className="border-b border-[var(--go-border)] pb-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--go-text)]">
                Espace client [EXT]{" "}
                <span className="font-mono font-normal tabular-nums text-[var(--go-muted)]">
                  ({extNodes.length})
                </span>
              </h2>
              {activeProject?.driveExternalRootId && (
                <a
                  href={`https://drive.google.com/drive/folders/${activeProject.driveExternalRootId}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Ouvrir l'espace client EXT dans Google Drive"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--go-border-strong)] text-[var(--go-muted)] hover:text-[var(--go-primary)] sm:h-7 sm:w-7"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--go-muted)]">
              Dossiers visibles par le client. Budget, contrats et planning 02.1
              sont automatiquement exclus.
            </p>
          </div>

          <div className="mt-3 max-h-[480px] divide-y divide-[var(--go-border)] overflow-y-auto">
            {extNodes.map((ext) => {
              const extDepth = Math.max(0, ext.code.split(".").length - 2);
              return (
                <div
                  key={ext.id}
                  className="flex items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div
                    className={`flex min-w-0 items-center gap-2 ${
                      extDepth > 0
                        ? "border-l-2 border-emerald-500/40 pl-3"
                        : ""
                    }`}
                  >
                    <Folder
                      className="h-4 w-4 shrink-0 text-[var(--go-success)]"
                      aria-hidden="true"
                    />
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                      {ext.code}
                    </span>
                    <span
                      title={ext.name}
                      className={`truncate ${
                        extDepth === 0
                          ? "font-semibold text-[var(--go-text)]"
                          : "font-medium text-[var(--go-text-secondary)]"
                      }`}
                    >
                      {ext.name}
                    </span>
                  </div>
                  {ext.driveFileId && (
                    <a
                      href={`https://drive.google.com/drive/folders/${ext.driveFileId}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Ouvrir ${ext.name} dans Google Drive`}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--go-muted)] hover:text-[var(--go-primary)] sm:h-7 sm:w-7"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* PDF Inline Preview Modal */}
      {pdfPreview && (
        <PdfPreviewModal
          open={Boolean(pdfPreview)}
          title={pdfPreview.title}
          previewUrl={pdfPreview.previewUrl}
          driveUrl={pdfPreview.driveUrl}
          onClose={() => setPdfPreview(null)}
        />
      )}

      {/* Google Doc Summary Preview Modal */}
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
                <Badge tone="primary">Google Docs</Badge>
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
                  "Document Google Docs prêt à consulter dans Drive."}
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

      {/* Export-Once 02.1 Modal (using shared accessible Modal!) */}
      <Modal
        open={exportModalOpen}
        onClose={() => {
          setExportModalOpen(false);
          setExportConfirmChecked(false);
        }}
        ariaLabel="Exporter un PDF du rétroplanning"
        maxWidthClass="max-w-md"
      >
        <div className="p-6">
          <div className="flex items-center gap-2 text-[var(--go-primary)]">
            <FileDown className="h-5 w-5" aria-hidden="true" />
            <h3 className="text-base font-bold text-[var(--go-text)]">
              Exporter un PDF du rétroplanning
            </h3>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--go-text-secondary)]">
            Un PDF figé daté sera déposé dans le dossier client{" "}
            <strong>Rétroplanning &amp; CR</strong>. Le planning actif (02.1) ne
            sera jamais synchronisé en continu vers l&apos;espace client.
          </p>

          <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3.5 text-xs text-[var(--go-text)]">
            <input
              type="checkbox"
              checked={exportConfirmChecked}
              onChange={(e) => setExportConfirmChecked(e.target.checked)}
              data-testid="confirm-manual-export-checkbox"
              className="mt-0.5 h-4 w-4 accent-indigo-600"
            />
            <span>
              Je confirme vouloir partager cet instantané PDF au client.
            </span>
          </label>

          <div className="mt-5 flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setExportModalOpen(false);
                setExportConfirmChecked(false);
              }}
            >
              Annuler
            </Button>
            <Button
              variant="primary"
              disabled={!exportConfirmChecked || exportingOnce}
              loading={exportingOnce}
              onClick={() => void handleExportOnce()}
              data-testid="confirm-export-once-btn"
            >
              {exportingOnce ? "Export..." : "Exporter le PDF"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
