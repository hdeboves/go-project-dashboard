"use client";

import { AlertTriangle, Info } from "lucide-react";
import type React from "react";
import { useId } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/components/ui/cn";

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary" | "warning";
  loading?: boolean;
  confirmDisabled?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  tone = "danger",
  loading = false,
  confirmDisabled = false,
}: ConfirmDialogProps) {
  const titleId = useId();
  const isDanger = tone === "danger";
  const isWarning = tone === "warning";

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      maxWidthClass="max-w-md"
      closeOnBackdrop={!loading}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
              isDanger
                ? "border-rose-600/25 bg-[var(--go-danger-container)] text-[var(--go-danger)]"
                : isWarning
                  ? "border-amber-600/25 bg-[var(--go-warning-container)] text-[var(--go-warning)]"
                  : "border-indigo-500/25 bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
            )}
            aria-hidden="true"
          >
            {isDanger || isWarning ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <Info className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-base font-bold text-[var(--go-text)]"
            >
              {title}
            </h2>
            <div className="mt-1.5 text-xs leading-relaxed text-[var(--go-text-secondary)]">
              {description}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--go-border)] pt-4">
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={isDanger ? "danger" : "primary"}
            size="md"
            loading={loading}
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
