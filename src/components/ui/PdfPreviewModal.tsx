"use client";

import { Download, ExternalLink, FileText, X } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";

export interface PdfPreviewModalProps {
  open: boolean;
  title: string;
  subtitle?: string | null;
  previewUrl: string;
  driveUrl?: string | null;
  downloadUrl?: string | null;
  downloadFilename?: string | null;
  onClose: () => void;
}

function PdfPreviewFrame({
  previewUrl,
  title,
}: {
  previewUrl: string;
  title: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const isLoading = Boolean(previewUrl) && !loaded;

  return (
    <div className="relative flex-1 bg-[var(--go-surface-subtle)]">
      {isLoading ? (
        <div className="pointer-events-none absolute inset-0 flex flex-col gap-3 bg-[var(--go-surface-subtle)] p-5">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="flex-1 w-full" rounded="lg" />
        </div>
      ) : null}
      <iframe
        src={previewUrl}
        title={title}
        onLoad={() => setLoaded(true)}
        className="h-full w-full border-0"
      />
    </div>
  );
}

export function PdfPreviewModal({
  open,
  title,
  subtitle,
  previewUrl,
  driveUrl,
  downloadUrl,
  downloadFilename,
  onClose,
}: PdfPreviewModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={title}
      maxWidthClass="max-w-4xl"
    >
      <div className="flex h-[84vh] flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--go-border)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-[var(--go-text)]">
                {title}
              </h3>
              {subtitle ? (
                <p className="truncate text-xs text-[var(--go-muted)]">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {driveUrl ? (
              <a
                href={driveUrl}
                target="_blank"
                rel="noreferrer"
                className="go-tactile inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-emerald-600/25 bg-[var(--go-success-container)] px-2.5 py-1.5 text-xs font-semibold text-[#047857] hover:brightness-95 dark:border-emerald-400/30 dark:text-emerald-300"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Drive
              </a>
            ) : null}
            <a
              href={downloadUrl ?? previewUrl}
              download={downloadFilename ?? title}
              className="go-tactile inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Télécharger
            </a>
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="go-tactile inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Ouvrir
            </a>
            <IconButton
              aria-label="Fermer l'aperçu PDF"
              icon={<X className="h-4 w-4" />}
              size="sm"
              onClick={onClose}
            />
          </div>
        </div>

        {open ? <PdfPreviewFrame key={previewUrl} previewUrl={previewUrl} title={title} /> : null}
      </div>
    </Modal>
  );
}
