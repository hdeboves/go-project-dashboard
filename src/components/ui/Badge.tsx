"use client";

import type React from "react";
import { cn } from "@/components/ui/cn";

export type BadgeTone =
  | "neutral"
  | "primary"
  | "success"
  | "warning"
  | "danger"
  | "brand-go"
  | "brand-intrus";

export type BadgeSize = "sm" | "md";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  size?: BadgeSize;
  dot?: boolean;
  icon?: React.ReactNode;
}

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: "px-2 py-0.5 text-[11px]",
  md: "px-2.5 py-1 text-xs",
};

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    "border-[var(--go-border-strong)] bg-[var(--go-surface-subtle)] text-[var(--go-text-secondary)]",
  primary:
    "border-indigo-500/25 bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]",
  success:
    "border-emerald-600/25 bg-[var(--go-success-container)] text-[#047857] dark:border-emerald-400/30 dark:text-emerald-300",
  warning:
    "border-amber-600/25 bg-[var(--go-warning-container)] text-[#92400E] dark:border-amber-400/30 dark:text-amber-300",
  danger:
    "border-rose-600/25 bg-[var(--go-danger-container)] text-[var(--go-danger-on-container)] dark:border-rose-400/30",
  "brand-go":
    "border-rose-600/25 bg-rose-50 text-[#BE123C] dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300",
  "brand-intrus":
    "border-violet-600/25 bg-violet-50 text-[#6D28D9] dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-300",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-[var(--go-muted)]",
  primary: "bg-[var(--go-primary)]",
  success: "bg-[var(--go-success)]",
  warning: "bg-[var(--go-warning)]",
  danger: "bg-[var(--go-danger)]",
  "brand-go": "bg-[var(--go-brand-go)]",
  "brand-intrus": "bg-[var(--go-brand-intrus)]",
};

export function Badge({
  tone = "neutral",
  size = "sm",
  dot = false,
  icon,
  className,
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={cn(
        "go-tabular inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap",
        SIZE_CLASSES[size],
        TONE_CLASSES[tone],
        className
      )}
      {...rest}
    >
      {dot ? (
        <span
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT_CLASSES[tone])}
          aria-hidden="true"
        />
      ) : null}
      {icon}
      {children}
    </span>
  );
}
