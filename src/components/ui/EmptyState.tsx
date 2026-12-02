"use client";

import type React from "react";
import { cn } from "@/components/ui/cn";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--go-border-strong)] bg-[var(--go-surface-subtle)]/50 text-center",
        compact ? "px-4 py-6" : "px-6 py-10",
        className
      )}
    >
      {icon ? (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] text-[var(--go-muted)] shadow-2xs">
          {icon}
        </div>
      ) : null}
      <h3 className="text-sm font-semibold text-[var(--go-text)]">{title}</h3>
      {description ? (
        <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--go-muted)]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
