"use client";

import {
  Calendar,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderGit2,
  Lock,
  Mail,
  Play,
  Presentation,
} from "lucide-react";
import type React from "react";
import { cn } from "@/components/ui/cn";

export type WorkspaceApp =
  | "drive"
  | "gmail"
  | "calendar"
  | "docs"
  | "sheets"
  | "slides";

export type WorkspaceChipTone =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "locked";

export interface WorkspaceChipProps {
  app: WorkspaceApp;
  label: string;
  status?: string;
  tone?: WorkspaceChipTone;
  href?: string;
  onPreview?: () => void;
  onAction?: () => void;
  actionLabel?: string;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}

const APP_META: Record<
  WorkspaceApp,
  {
    name: string;
    icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
    tintClass: string;
  }
> = {
  drive: {
    name: "Drive",
    icon: FolderGit2,
    tintClass: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  },
  gmail: {
    name: "Gmail",
    icon: Mail,
    tintClass: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
  },
  calendar: {
    name: "Calendar",
    icon: Calendar,
    tintClass: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300",
  },
  docs: {
    name: "Docs",
    icon: FileText,
    tintClass: "bg-blue-500/12 text-blue-700 dark:text-blue-300",
  },
  sheets: {
    name: "Sheets",
    icon: FileSpreadsheet,
    tintClass: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  },
  slides: {
    name: "Slides",
    icon: Presentation,
    tintClass: "bg-amber-500/12 text-amber-800 dark:text-amber-300",
  },
};

const TONE_CLASSES: Record<WorkspaceChipTone, string> = {
  neutral:
    "border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-text)]",
  success:
    "border-emerald-600/25 bg-[var(--go-success-container)] text-[#047857] dark:border-emerald-400/30 dark:text-emerald-300",
  warning:
    "border-amber-600/25 bg-[var(--go-warning-container)] text-[#92400E] dark:border-amber-400/30 dark:text-amber-300",
  danger:
    "border-rose-600/25 bg-[var(--go-danger-container)] text-[var(--go-danger-on-container)] dark:border-rose-400/30",
  locked:
    "border-[var(--go-border-strong)] bg-[var(--go-surface-subtle)] text-[var(--go-text-secondary)]",
};

export function WorkspaceChip({
  app,
  label,
  status,
  tone = "neutral",
  href,
  onPreview,
  onAction,
  actionLabel,
  disabled = false,
  compact = false,
  className,
}: WorkspaceChipProps) {
  const meta = APP_META[app];
  const AppIcon = meta.icon;

  const chipContent = (
    <>
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-lg",
          compact ? "h-5 w-5" : "h-6 w-6",
          meta.tintClass
        )}
        aria-hidden="true"
      >
        <AppIcon className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} />
      </span>
      <span className="min-w-0 truncate font-medium">{label}</span>
      {status ? (
        <span className="go-tabular inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--go-surface)]/80 px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-[var(--go-border)] dark:bg-black/25">
          {tone === "locked" ? (
            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
          ) : null}
          <span>{status}</span>
        </span>
      ) : tone === "locked" ? (
        <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : null}
    </>
  );

  const baseShellClass = cn(
    "inline-flex max-w-full items-center gap-2 rounded-xl border text-xs transition-colors",
    compact ? "px-2 py-1" : "px-2.5 py-1.5",
    TONE_CLASSES[tone],
    disabled ? "opacity-55" : "",
    className
  );

  // Pure external link chip (zero nested interactive elements)
  if (!onPreview && !onAction && href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        data-workspace-app={app}
        data-workspace-tone={tone}
        aria-label={`Ouvrir ${label} dans Google ${meta.name}`}
        className={cn(
          baseShellClass,
          "hover:border-[var(--go-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)]"
        )}
      >
        {chipContent}
        <ExternalLink
          className="h-3 w-3 shrink-0 opacity-70"
          aria-hidden="true"
        />
      </a>
    );
  }

  return (
    <div
      data-workspace-app={app}
      data-workspace-tone={tone}
      className={baseShellClass}
    >
      {onPreview ? (
        <button
          type="button"
          onClick={onPreview}
          disabled={disabled}
          className="flex min-w-0 items-center gap-2 text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)] rounded-md"
        >
          {chipContent}
        </button>
      ) : (
        <div className="flex min-w-0 items-center gap-2">{chipContent}</div>
      )}

      {onAction ? (
        <button
          type="button"
          onClick={onAction}
          disabled={disabled}
          aria-label={actionLabel ?? `Exécuter ${label}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--go-primary-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--go-primary-on-container)] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)] disabled:pointer-events-none"
        >
          <Play className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
          {actionLabel ? <span>{actionLabel}</span> : null}
        </button>
      ) : null}

      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          aria-label={`Ouvrir ${label} dans Google ${meta.name}`}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-75 hover:bg-black/5 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)] dark:hover:bg-white/10"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}
