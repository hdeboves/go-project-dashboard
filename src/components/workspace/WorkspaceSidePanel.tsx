"use client";

import {
  Calendar,
  ExternalLink,
  FileText,
  FolderGit2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { type WorkspaceTab, useShell } from "@/components/ShellContext";
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  PdfPreviewModal,
  SideSheet,
  Skeleton,
  Tabs,
} from "@/components/ui";
import { WorkspaceSmartChip } from "@/components/workspace/WorkspaceSmartChip";
import type { NodeSyncPolicy } from "@/lib/drive/sync-policy";

interface WorkspaceSummaryNode {
  code: string;
  name: string;
  driveFileId: string | null;
  driveUrl: string | null;
  linkedFileId: string | null;
  linkedFileUrl: string | null;
  syncMode: string;
  extMirrorCode: string | null;
  extMirrorFileId: string | null;
  validationStatus: string | null;
  driftDetected: boolean;
  isRetroplanningLocked: boolean;
  isProdImmutable: boolean;
}

interface WorkspaceSummaryPayload {
  project: {
    id: string;
    codeProjet: string;
    client: string;
    nomJeu: string;
    category: string;
    isSandbox: boolean;
    driveInternalRootId: string | null;
    driveExternalRootId: string | null;
    calendarId: string | null;
  };
  drive: {
    internalRootUrl: string | null;
    externalRootUrl: string | null;
    nodes: WorkspaceSummaryNode[];
  };
  gmail: {
    draftFirstEnforced: boolean;
    gmailInboxDraftsUrl: string;
    gmailLabelId: string | null;
    pennylaneDraftsCount: number;
    weeklyDraftsCount: number;
    totalDraftsCount: number;
    latestWeeklyDraftId: string | null;
    latestInvoiceDraftId: string | null;
    pendingInvoicesCount: number;
    cpConflictCount: number;
    gmailScannedInvoicesCount: number;
    pendingRetroProposalsCount: number;
    meetingNotesCount: number;
  };
  calendar: {
    calendarId: string | null;
    calendarUrl: string | null;
    isSecondaryCalendar: boolean;
    liveEventsAvailable: boolean;
    events: Array<{
      id: string;
      summary: string;
      description?: string | null;
      start: string | null;
      end: string | null;
      status?: string | null;
      source: "google" | "local_db";
    }>;
  };
  r4Compliance: {
    retroplanningLocked: boolean;
    retroplanningNodeCode: string;
    retroplanningPolicy: string;
    prodImmutableIds: string[];
    hasProdImmutableReference: boolean;
    sandboxModeEnabled: boolean;
    gmailDraftFirstOnly: boolean;
    invoicesHtOnly: boolean;
    budgetThresholds: {
      vigilancePct: number;
      settledPct: number;
      overrunMinExclusivePct: number;
    };
  };
}

interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  nodeCode: string;
  folderId: string;
  webViewLink: string | null;
  previewUrl: string | null;
  isRetroplanningLocked: boolean;
  isProdImmutable: boolean;
  syncPolicy: NodeSyncPolicy | string;
}

interface DocListEntry {
  id: string;
  name: string;
  folderCode: string;
  webViewLink: string | null;
  mimeType: string;
  modifiedTime?: string | null;
  previewUrl?: string | null;
}

interface DocSummaryPreview {
  documentId: string;
  title: string;
  revisionId: string | null;
  paragraphs: string[];
  previewText: string;
  wordCount: number;
  webViewLink: string | null;
}

function formatEventDate(iso: string | null): string {
  if (!iso) return "Date à confirmer";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(parsed));
}

function mapNodeToApp(code: string): "drive" | "sheets" | "slides" | "docs" {
  if (code === "001.1" || code === "002.1" || code === "006.2") return "sheets";
  if (code === "003.2" || code === "006.3") return "slides";
  if (code === "002.3") return "docs";
  return "drive";
}

export function WorkspaceSidePanel() {
  const {
    status,
    workspaceOpen,
    setWorkspaceOpen,
    activeWorkspaceTab,
    setActiveWorkspaceTab,
  } = useShell();

  const activeProject = status?.activeProject ?? null;

  const [summary, setSummary] = useState<WorkspaceSummaryPayload | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [driveFiles, setDriveFiles] = useState<DriveFileEntry[]>([]);
  const [docsList, setDocsList] = useState<DocListEntry[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);

  const [pdfPreview, setPdfPreview] = useState<{
    title: string;
    previewUrl: string;
    driveUrl?: string | null;
  } | null>(null);

  const [docPreview, setDocPreview] = useState<DocSummaryPreview | null>(null);
  const [docPreviewLoading, setDocPreviewLoading] = useState(false);

  const loadSummary = useCallback(async (projectId: string) => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/workspace-summary`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setSummaryError("Résumé Workspace temporairement indisponible.");
        return;
      }
      const data = (await res.json()) as WorkspaceSummaryPayload;
      setSummary(data);
    } catch {
      setSummaryError("Impossible de contacter l'API Workspace.");
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const loadDriveAndDocs = useCallback(async (projectId: string) => {
    setDriveLoading(true);
    try {
      const [filesRes, docsRes] = await Promise.all([
        fetch(`/api/projects/${projectId}/drive/files`, { cache: "no-store" }),
        fetch(`/api/projects/${projectId}/docs?folderCode=002.3`, {
          cache: "no-store",
        }),
      ]);
      if (filesRes.ok) {
        const filesData = (await filesRes.json()) as {
          files?: DriveFileEntry[];
        };
        setDriveFiles(filesData.files ?? []);
      }
      if (docsRes.ok) {
        const docsData = (await docsRes.json()) as { docs?: DocListEntry[] };
        setDocsList(docsData.docs ?? []);
      }
    } catch {
      // keep existing fallback view
    } finally {
      setDriveLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!workspaceOpen || !activeProject?.id) return;
    let active = true;
    const projectId = activeProject.id;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadSummary(projectId);
    };
    void init();
    return () => {
      active = false;
    };
  }, [workspaceOpen, activeProject?.id, loadSummary]);

  useEffect(() => {
    if (!workspaceOpen || !activeProject?.id) return;
    if (activeWorkspaceTab !== "drive") return;
    let active = true;
    const projectId = activeProject.id;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadDriveAndDocs(projectId);
    };
    void init();
    return () => {
      active = false;
    };
  }, [workspaceOpen, activeProject?.id, activeWorkspaceTab, loadDriveAndDocs]);

  async function handleOpenDocSummary(docId: string, fallbackTitle: string) {
    if (!activeProject?.id) return;
    setDocPreviewLoading(true);
    setDocPreview({
      documentId: docId,
      title: fallbackTitle,
      revisionId: null,
      paragraphs: [],
      previewText: "",
      wordCount: 0,
      webViewLink: null,
    });
    try {
      const res = await fetch(
        `/api/projects/${activeProject.id}/docs?documentId=${encodeURIComponent(docId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = (await res.json()) as { preview?: DocSummaryPreview };
        if (json.preview) {
          setDocPreview(json.preview);
        }
      }
    } finally {
      setDocPreviewLoading(false);
    }
  }

  const subtitle = activeProject
    ? `${activeProject.client} · ${activeProject.nomJeu} (${activeProject.codeProjet})`
    : "Sélectionnez un projet pour explorer Google Workspace";

  const fallbackDriveIntUrl = activeProject?.driveInternalRootId
    ? `https://drive.google.com/drive/folders/${activeProject.driveInternalRootId}`
    : null;
  const fallbackDriveExtUrl = activeProject?.driveExternalRootId
    ? `https://drive.google.com/drive/folders/${activeProject.driveExternalRootId}`
    : null;

  return (
    <>
      <SideSheet
        open={workspaceOpen}
        onClose={() => setWorkspaceOpen(false)}
        title="Google Workspace"
        subtitle={subtitle}
        headerActions={
          activeProject ? (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 sm:min-h-8"
              onClick={() => {
                void loadSummary(activeProject.id);
                if (activeWorkspaceTab === "drive") {
                  void loadDriveAndDocs(activeProject.id);
                }
              }}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Actualiser
            </Button>
          ) : null
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--go-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--go-success)]" aria-hidden="true" />
              PROD immuable · Rétro 02.1 verrouillé
            </span>
            <Link
              href="/settings"
              onClick={() => setWorkspaceOpen(false)}
              className="font-semibold text-[var(--go-primary)] hover:underline"
            >
              Connexion Google →
            </Link>
          </div>
        }
      >
        {!activeProject ? (
          <EmptyState
            icon={<FolderGit2 className="h-5 w-5" aria-hidden="true" />}
            title="Aucun projet actif"
            description="Sélectionnez ou créez un projet pour accéder à ses dossiers Drive, Google Sheets, Slides, brouillons Gmail et agenda."
            action={
              <Link
                href="/projects"
                onClick={() => setWorkspaceOpen(false)}
                className="go-btn-primary inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-xs font-semibold sm:min-h-9"
              >
                Voir le portefeuille
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            <Tabs
              variant="segmented"
              ariaLabel="Sections Google Workspace"
              value={activeWorkspaceTab}
              onChange={(id) => setActiveWorkspaceTab(id as WorkspaceTab)}
              className="[&_[role=tab]]:min-h-11 sm:[&_[role=tab]]:min-h-8"
              items={[
                { id: "overview", label: "Aperçu" },
                {
                  id: "drive",
                  label: "Drive",
                  badge: summary?.drive.nodes.length,
                },
                {
                  id: "comms",
                  label: "Comms & Agenda",
                  badge: summary?.gmail.totalDraftsCount,
                },
              ]}
            />

            {/* R4 Non-Negotiable Guard Strip */}
            <div className="flex flex-wrap gap-1.5">
              <Badge
                tone="neutral"
                icon={<Lock className="h-3 w-3" aria-hidden="true" />}
              >
                VERROU 02.1 · Jamais synchro [EXT]
              </Badge>
              <Badge
                tone="success"
                icon={<ShieldCheck className="h-3 w-3" aria-hidden="true" />}
              >
                PROD IMMUABLE
              </Badge>
              <Badge tone="primary">Gmail Draft-First</Badge>
              <Badge tone="neutral">Agenda secondaire</Badge>
            </div>

            {summaryLoading && !summary ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" rounded="lg" />
                <Skeleton className="h-16 w-full" rounded="lg" />
                <Skeleton className="h-24 w-full" rounded="lg" />
              </div>
            ) : null}

            {summaryError && !summary ? (
              <EmptyState
                compact
                title="Synchronisation Workspace en attente"
                description={summaryError}
                action={
                  <Button
                    variant="secondary"
                    className="min-h-11 sm:min-h-9"
                    onClick={() => void loadSummary(activeProject.id)}
                  >
                    Réessayer
                  </Button>
                }
              />
            ) : null}

            {activeWorkspaceTab === "overview" && (
              <div className="space-y-4">
                {/* Summary KPI Counters */}
                {summary && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3">
                      <p className="text-[11px] font-medium text-[var(--go-muted)]">
                        Brouillons Gmail
                      </p>
                      <p className="go-tabular mt-1 font-mono text-lg font-bold tabular-nums text-[var(--go-text)]">
                        {summary.gmail.totalDraftsCount}
                      </p>
                      <p className="text-[11px] text-[var(--go-muted)]">
                        Draft-First uniquement
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3">
                      <p className="text-[11px] font-medium text-[var(--go-muted)]">
                        Factures en attente
                      </p>
                      <p className="go-tabular mt-1 font-mono text-lg font-bold tabular-nums text-[var(--go-text)]">
                        {summary.gmail.pendingInvoicesCount}
                      </p>
                      <p className="text-[11px] text-[var(--go-muted)]">
                        100 % HT (zéro TVA)
                      </p>
                    </div>
                  </div>
                )}

                {/* Smart Chips Hub */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                    Ressources Google du projet
                  </p>
                  <div className="flex flex-col gap-2">
                    <WorkspaceSmartChip
                      app="drive"
                      label="Dossier Drive [INT]"
                      status={
                        summary?.drive.internalRootUrl || fallbackDriveIntUrl
                          ? "Lié"
                          : "Non lié"
                      }
                      tone={
                        summary?.drive.internalRootUrl || fallbackDriveIntUrl
                          ? "success"
                          : "neutral"
                      }
                      href={
                        summary?.drive.internalRootUrl ??
                        fallbackDriveIntUrl ??
                        undefined
                      }
                      meta={{
                        title: "Racine Drive Interne [INT]",
                        description:
                          "Arborescence complète 01..06 protégée par SANDBOX_GUARD.",
                        policyNote: "PROD IMMUABLE",
                      }}
                    />

                    {(summary?.drive.externalRootUrl || fallbackDriveExtUrl) && (
                      <WorkspaceSmartChip
                        app="drive"
                        label="Espace Client [EXT]"
                        status="Miroir client"
                        tone="warning"
                        href={
                          summary?.drive.externalRootUrl ??
                          fallbackDriveExtUrl ??
                          undefined
                        }
                        meta={{
                          title: "Dossier Partagé Client [EXT]",
                          description:
                            "Contient uniquement les livrables validés. Le rétroplanning 02.1 n'y est jamais synchronisé en continu.",
                          policyNote: "Barrière [INT] → [EXT]",
                        }}
                      />
                    )}

                    {summary?.drive.nodes.map((node) => (
                      <WorkspaceSmartChip
                        key={node.code}
                        app={mapNodeToApp(node.code)}
                        label={`${node.code} · ${node.name}`}
                        status={
                          node.isRetroplanningLocked
                            ? "VERROU 02.1"
                            : node.driftDetected
                              ? "À publier"
                              : node.driveUrl || node.linkedFileUrl
                                ? "Lié"
                                : "Local"
                        }
                        tone={
                          node.isRetroplanningLocked
                            ? "locked"
                            : node.driftDetected
                              ? "warning"
                              : node.driveUrl || node.linkedFileUrl
                                ? "success"
                                : "neutral"
                        }
                        href={node.linkedFileUrl ?? node.driveUrl ?? undefined}
                        meta={{
                          title: `${node.code} — ${node.name}`,
                          description: node.isRetroplanningLocked
                            ? "Document interne strictement privé. Export PDF manuel uniquement."
                            : `Mode de synchronisation : ${node.syncMode}`,
                          policyNote: node.isRetroplanningLocked
                            ? "VERROU 02.1 · Jamais synchro [EXT]"
                            : node.isProdImmutable
                              ? "PROD IMMUABLE"
                              : null,
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeWorkspaceTab === "drive" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                    Fichiers &amp; Docs Google (01..06)
                  </p>
                  <Link
                    href="/drive"
                    onClick={() => setWorkspaceOpen(false)}
                    className="text-[11px] font-semibold text-[var(--go-primary)] hover:underline"
                  >
                    Explorateur complet →
                  </Link>
                </div>

                {driveLoading ? (
                  <div className="space-y-2.5">
                    <Skeleton className="h-14 w-full" rounded="lg" />
                    <Skeleton className="h-14 w-full" rounded="lg" />
                  </div>
                ) : driveFiles.length === 0 && docsList.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<FolderGit2 className="h-5 w-5" aria-hidden="true" />}
                    title="Aucun fichier listé"
                    description="Connectez Google Drive ou consultez l'explorateur complet pour parcourir les dossiers 01..06."
                    action={
                      <Link
                        href="/drive"
                        onClick={() => setWorkspaceOpen(false)}
                        className="inline-flex min-h-11 items-center rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)] sm:min-h-9"
                      >
                        Ouvrir /drive
                      </Link>
                    }
                  />
                ) : (
                  <div className="space-y-2">
                    {docsList.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileText
                            className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[var(--go-text)]">
                              {doc.name}
                            </p>
                            <p className="text-[11px] text-[var(--go-muted)]">
                              Google Doc · Dossier {doc.folderCode}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            variant="tonal"
                            size="sm"
                            className="min-h-11 sm:min-h-8"
                            onClick={() =>
                              void handleOpenDocSummary(doc.id, doc.name)
                            }
                          >
                            Aperçu
                          </Button>
                          {doc.webViewLink && (
                            <a
                              href={doc.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Ouvrir ${doc.name} dans Google Docs`}
                              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-muted)] hover:text-[var(--go-text)] sm:h-8 sm:w-8"
                            >
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}

                    {driveFiles.map((file) => {
                      const isPdf = file.mimeType.includes("pdf");
                      return (
                        <div
                          key={file.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[var(--go-text)]">
                              {file.name}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <Badge tone="neutral">{file.nodeCode}</Badge>
                              {file.isRetroplanningLocked && (
                                <Badge
                                  tone="neutral"
                                  icon={<Lock className="h-3 w-3" aria-hidden="true" />}
                                >
                                  VERROU 02.1
                                </Badge>
                              )}
                              {file.isProdImmutable && (
                                <Badge tone="success">PROD IMMUABLE</Badge>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {isPdf && file.previewUrl && (
                              <Button
                                variant="secondary"
                                size="sm"
                                className="min-h-11 sm:min-h-8"
                                onClick={() =>
                                  setPdfPreview({
                                    title: file.name,
                                    previewUrl: file.previewUrl!,
                                    driveUrl: file.webViewLink,
                                  })
                                }
                              >
                                PDF
                              </Button>
                            )}
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Ouvrir ${file.name} dans Google Drive`}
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
            )}

            {activeWorkspaceTab === "comms" && (
              <div className="space-y-4">
                {/* Gmail Draft-First Section */}
                <div className="rounded-2xl border border-[var(--go-border)] bg-[var(--go-surface)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Mail
                        className="h-4 w-4 text-[var(--go-primary)]"
                        aria-hidden="true"
                      />
                      <h3 className="text-xs font-bold text-[var(--go-text)]">
                        Gmail (Draft-First strict)
                      </h3>
                    </div>
                    <Badge tone="primary">Aucun envoi auto</Badge>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-[var(--go-surface-subtle)] p-2.5">
                      <span className="block text-[11px] text-[var(--go-muted)]">
                        Brouillons Pennylane
                      </span>
                      <span className="go-tabular font-mono text-base font-bold tabular-nums text-[var(--go-text)]">
                        {summary?.gmail.pennylaneDraftsCount ?? 0}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[var(--go-surface-subtle)] p-2.5">
                      <span className="block text-[11px] text-[var(--go-muted)]">
                        Brouillons Weekly
                      </span>
                      <span className="go-tabular font-mono text-base font-bold tabular-nums text-[var(--go-text)]">
                        {summary?.gmail.weeklyDraftsCount ?? 0}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <a
                      href={
                        summary?.gmail.gmailInboxDraftsUrl ??
                        "https://mail.google.com/mail/u/0/#drafts"
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[var(--go-primary-container)] px-3 py-1.5 text-xs font-semibold text-[var(--go-primary-on-container)] hover:brightness-95 sm:min-h-8"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Ouvrir Gmail #drafts
                    </a>
                    <Link
                      href="/weeklys"
                      onClick={() => setWorkspaceOpen(false)}
                      className="inline-flex min-h-11 items-center rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)] sm:min-h-8"
                    >
                      Composer Weekly
                    </Link>
                  </div>
                </div>

                {/* Secondary Google Calendar Section */}
                <div className="rounded-2xl border border-[var(--go-border)] bg-[var(--go-surface)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Calendar
                        className="h-4 w-4 text-[var(--go-primary)]"
                        aria-hidden="true"
                      />
                      <h3 className="text-xs font-bold text-[var(--go-text)]">
                        Google Calendar
                      </h3>
                    </div>
                    <Badge tone="neutral">
                      {summary?.calendar.isSecondaryCalendar
                        ? "Agenda secondaire"
                        : "Primary interdit"}
                    </Badge>
                  </div>

                  <div className="mt-3 space-y-2">
                    {summary?.calendar.events &&
                    summary.calendar.events.length > 0 ? (
                      summary.calendar.events.slice(0, 5).map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] px-3 py-2 text-xs"
                        >
                          <p className="font-semibold text-[var(--go-text)]">
                            {ev.summary}
                          </p>
                          <p className="go-tabular mt-0.5 font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                            {formatEventDate(ev.start)}
                          </p>
                        </div>
                      ))
                    ) : (
                      <p className="text-[11px] text-[var(--go-muted)]">
                        Aucun événement à venir sur l&apos;agenda secondaire du
                        projet.
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {summary?.calendar.calendarUrl && (
                      <a
                        href={summary.calendar.calendarUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)] sm:min-h-8"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Ouvrir Calendar
                      </a>
                    )}
                    <Link
                      href="/calendar"
                      onClick={() => setWorkspaceOpen(false)}
                      className="inline-flex min-h-11 items-center rounded-lg bg-[var(--go-primary-container)] px-3 py-1.5 text-xs font-semibold text-[var(--go-primary-on-container)] hover:brightness-95 sm:min-h-8"
                    >
                      Gérer les rappels →
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </SideSheet>

      {pdfPreview && (
        <PdfPreviewModal
          open={Boolean(pdfPreview)}
          title={pdfPreview.title}
          previewUrl={pdfPreview.previewUrl}
          driveUrl={pdfPreview.driveUrl}
          onClose={() => setPdfPreview(null)}
        />
      )}

      {docPreview && (
        <Modal
          open={Boolean(docPreview)}
          onClose={() => setDocPreview(null)}
          ariaLabel={docPreview.title}
          maxWidthClass="max-w-xl"
        >
          <div className="p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--go-border)] pb-3">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-[var(--go-text)]">
                  {docPreview.title}
                </h3>
                {docPreview.wordCount > 0 && (
                  <p className="go-tabular mt-0.5 text-[11px] tabular-nums text-[var(--go-muted)]">
                    {docPreview.wordCount} mots
                  </p>
                )}
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11 sm:min-h-8"
                onClick={() => setDocPreview(null)}
              >
                Fermer
              </Button>
            </div>

            <div className="mt-4 max-h-80 space-y-2 overflow-y-auto text-xs leading-relaxed text-[var(--go-text-secondary)]">
              {docPreviewLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-4/6" />
                </div>
              ) : docPreview.paragraphs.length > 0 ? (
                docPreview.paragraphs.map((p, idx) => <p key={idx}>{p}</p>)
              ) : (
                <p className="text-[var(--go-muted)]">
                  {docPreview.previewText ||
                    "Aperçu textuel non disponible pour ce document."}
                </p>
              )}
            </div>

            {docPreview.webViewLink && (
              <div className="mt-4 flex justify-end border-t border-[var(--go-border)] pt-3">
                <a
                  href={docPreview.webViewLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[var(--go-primary-container)] px-3 py-1.5 text-xs font-semibold text-[var(--go-primary-on-container)] hover:brightness-95 sm:min-h-9"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Ouvrir dans Google Docs
                </a>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
