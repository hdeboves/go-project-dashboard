"use client";

import {
  Calendar,
  ChevronDown,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderGit2,
  Lock,
  Mail,
  PanelRightOpen,
  Presentation,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useShell } from "@/components/ShellContext";
import { Badge } from "@/components/ui";

export function WorkspaceQuickBar() {
  const { status, setWorkspaceOpen, setActiveWorkspaceTab } = useShell();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeProject = status?.activeProject ?? null;

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  if (!activeProject) return null;

  const driveRootUrl = activeProject.driveInternalRootId
    ? `https://drive.google.com/drive/folders/${activeProject.driveInternalRootId}`
    : null;
  const budgetSheetUrl = activeProject.budgetSheetId
    ? `https://docs.google.com/spreadsheets/d/${activeProject.budgetSheetId}/edit`
    : null;
  const retroSheetUrl = activeProject.retroplanningSheetId
    ? `https://docs.google.com/spreadsheets/d/${activeProject.retroplanningSheetId}/edit`
    : null;
  const weeklySlidesUrl = activeProject.weeklyTemplateSlidesId
    ? `https://docs.google.com/presentation/d/${activeProject.weeklyTemplateSlidesId}/edit`
    : null;
  const calendarUrl = activeProject.calendarId
    ? `https://calendar.google.com/calendar/u/0/r?cid=${encodeURIComponent(activeProject.calendarId)}`
    : null;

  return (
    <div ref={containerRef} className="relative hidden sm:inline-flex">
      <button
        type="button"
        data-testid="workspace-quickbar-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Accès rapide Google Workspace du projet actif"
        className="go-tactile inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 text-xs font-medium text-[var(--go-text-secondary)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
      >
        <Sparkles
          className="h-3.5 w-3.5 text-[var(--go-primary)]"
          aria-hidden="true"
        />
        <span>Workspace</span>
        <ChevronDown className="h-3 w-3 text-[var(--go-muted)]" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Accès rapide Google Workspace"
          className="animate-popover-in absolute top-full right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-[var(--go-border-strong)] bg-[var(--go-surface-elevated)] text-[var(--go-text)] shadow-2xl sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--go-border)] px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--go-text)]">
                Suite Google Workspace
              </p>
              <p className="truncate text-[11px] text-[var(--go-muted)]">
                {activeProject.client} · {activeProject.nomJeu}
              </p>
            </div>
            <Badge tone="primary" className="font-mono">
              {activeProject.codeProjet}
            </Badge>
          </div>

          <div className="grid grid-cols-1 gap-1.5 p-2.5">
            {driveRootUrl ? (
              <a
                href={driveRootUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
              >
                <span className="flex items-center gap-2.5">
                  <FolderGit2 className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <span className="font-semibold">Drive racine [INT]</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-[var(--go-muted)]" aria-hidden="true" />
              </a>
            ) : (
              <Link
                href="/drive"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
              >
                <span className="flex items-center gap-2.5">
                  <FolderGit2 className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <span className="font-semibold">Explorateur Drive</span>
                </span>
                <span className="text-[11px] text-[var(--go-muted)]">Ouvrir</span>
              </Link>
            )}

            {budgetSheetUrl ? (
              <a
                href={budgetSheetUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
              >
                <span className="flex items-center gap-2.5">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="font-semibold">Budget Sheet 01.1</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-[var(--go-muted)]" aria-hidden="true" />
              </a>
            ) : (
              <Link
                href="/budget"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
              >
                <span className="flex items-center gap-2.5">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="font-semibold">Budget 100 % HT</span>
                </span>
                <span className="text-[11px] text-[var(--go-muted)]">Ouvrir</span>
              </Link>
            )}

            <div className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]">
              <a
                href={retroSheetUrl ?? "/retroplanning"}
                target={retroSheetUrl ? "_blank" : undefined}
                rel={retroSheetUrl ? "noreferrer" : undefined}
                onClick={() => setOpen(false)}
                className="flex min-w-0 flex-1 items-center gap-2.5"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--go-muted)]" aria-hidden="true" />
                <span className="truncate font-semibold">Rétroplanning 02.1</span>
              </a>
              <Badge
                tone="neutral"
                icon={<Lock className="h-3 w-3" aria-hidden="true" />}
              >
                VERROU 02.1
              </Badge>
            </div>

            <Link
              href="/meetings"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
            >
              <span className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span className="font-semibold">Docs CR Krisp 02.3</span>
              </span>
              <span className="text-[11px] text-[var(--go-muted)]">Ouvrir</span>
            </Link>

            {weeklySlidesUrl ? (
              <a
                href={weeklySlidesUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
              >
                <span className="flex items-center gap-2.5">
                  <Presentation className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span className="font-semibold">Slides Weekly 03.2</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-[var(--go-muted)]" aria-hidden="true" />
              </a>
            ) : (
              <Link
                href="/weeklys"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
              >
                <span className="flex items-center gap-2.5">
                  <Presentation className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span className="font-semibold">Weeklys Slides 03.2</span>
                </span>
                <span className="text-[11px] text-[var(--go-muted)]">Ouvrir</span>
              </Link>
            )}

            <a
              href="https://mail.google.com/mail/u/0/#drafts"
              target="_blank"
              rel="noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
            >
              <span className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 text-[var(--go-primary)]" aria-hidden="true" />
                <span className="font-semibold">Gmail #drafts</span>
              </span>
              <Badge tone="primary">Draft-First</Badge>
            </a>

            {calendarUrl ? (
              <a
                href={calendarUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
              >
                <span className="flex items-center gap-2.5">
                  <Calendar className="h-4 w-4 text-[var(--go-primary)]" aria-hidden="true" />
                  <span className="font-semibold">Agenda secondaire</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-[var(--go-muted)]" aria-hidden="true" />
              </a>
            ) : (
              <Link
                href="/calendar"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-[var(--go-surface-subtle)]"
              >
                <span className="flex items-center gap-2.5">
                  <Calendar className="h-4 w-4 text-[var(--go-primary)]" aria-hidden="true" />
                  <span className="font-semibold">Agenda secondaire</span>
                </span>
                <span className="text-[11px] text-[var(--go-muted)]">Ouvrir</span>
              </Link>
            )}
          </div>

          <div className="border-t border-[var(--go-border)] bg-[var(--go-surface)] px-3 py-2.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setActiveWorkspaceTab("overview");
                setWorkspaceOpen(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--go-primary-container)] px-3 py-2 text-xs font-semibold text-[var(--go-primary-on-container)] transition-[filter] hover:brightness-95"
            >
              <PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Ouvrir le panneau Google Workspace
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
