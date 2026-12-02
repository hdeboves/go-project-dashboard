"use client";

import { ExternalLink, Eye, Info, Lock, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Badge,
  WorkspaceChip,
  type WorkspaceChipProps,
  cn,
} from "@/components/ui";

export interface WorkspaceSmartChipMeta {
  title?: string;
  description?: string;
  lastSynced?: string | null;
  policyNote?: string | null;
  owner?: string | null;
}

export interface WorkspaceSmartChipProps extends WorkspaceChipProps {
  meta?: WorkspaceSmartChipMeta;
  previewLabel?: string;
}

export function WorkspaceSmartChip({
  meta,
  previewLabel = "Aperçu",
  className,
  ...chipProps
}: WorkspaceSmartChipProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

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

  if (!meta) {
    return (
      <div
        className={cn(
          "inline-flex max-w-full items-center [&_a]:min-h-11 [&_a]:min-w-11 sm:[&_a]:min-h-7 sm:[&_a]:min-w-7 [&_button]:min-h-11 sm:[&_button]:min-h-7",
          className
        )}
      >
        <WorkspaceChip {...chipProps} />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative inline-flex max-w-full items-center gap-1.5 [&_a]:min-h-11 [&_a]:min-w-11 sm:[&_a]:min-h-7 sm:[&_a]:min-w-7 [&_button]:min-h-11 sm:[&_button]:min-h-7",
        className
      )}
    >
      <WorkspaceChip {...chipProps} />

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Détails ${chipProps.label}`}
        aria-expanded={open}
        title="Voir les métadonnées Google Workspace"
        className="go-tactile inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-muted)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)] sm:h-7 sm:w-7"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={meta.title ?? chipProps.label}
          className="animate-popover-in absolute top-full left-0 z-50 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--go-border-strong)] bg-[var(--go-surface-elevated)] p-3.5 text-xs text-[var(--go-text)] shadow-2xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[var(--go-text)]">
                {meta.title ?? chipProps.label}
              </p>
              {chipProps.status && (
                <p className="mt-0.5 text-[11px] font-medium text-[var(--go-muted)]">
                  Statut : {chipProps.status}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fermer la fiche"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--go-muted)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)] sm:h-6 sm:w-6"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {meta.description && (
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--go-text-secondary)]">
              {meta.description}
            </p>
          )}

          {meta.policyNote && (
            <div className="mt-2.5">
              <Badge
                tone={chipProps.tone === "locked" ? "neutral" : "primary"}
                icon={
                  chipProps.tone === "locked" ? (
                    <Lock className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  )
                }
              >
                {meta.policyNote}
              </Badge>
            </div>
          )}

          {(meta.lastSynced || meta.owner) && (
            <div className="mt-2.5 space-y-1 border-t border-[var(--go-border)] pt-2 text-[11px] text-[var(--go-muted)]">
              {meta.lastSynced && (
                <p className="go-tabular tabular-nums">
                  Synchro : {meta.lastSynced}
                </p>
              )}
              {meta.owner && <p>Responsable : {meta.owner}</p>}
            </div>
          )}

          {(chipProps.onPreview || chipProps.href) && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--go-border)] pt-2.5">
              {chipProps.onPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    chipProps.onPreview?.();
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[var(--go-primary-container)] px-2.5 py-1 text-[11px] font-semibold text-[var(--go-primary-on-container)] hover:brightness-95 sm:min-h-7"
                >
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  {previewLabel}
                </button>
              )}
              {chipProps.href && (
                <a
                  href={chipProps.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)] sm:min-h-7"
                >
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  Ouvrir
                </a>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
