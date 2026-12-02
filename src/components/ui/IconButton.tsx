"use client";

import { Loader2 } from "lucide-react";
import type React from "react";
import type { ButtonSize, ButtonVariant } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";

export interface IconButtonProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    "aria-label" | "children"
  > {
  "aria-label": string;
  icon: React.ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 w-8",
  md: "h-9 w-9",
  lg: "h-11 w-11",
};

const ICON_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "go-btn-primary",
  secondary:
    "border border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)] shadow-2xs",
  tonal:
    "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)] hover:brightness-95 dark:hover:brightness-110",
  ghost:
    "text-[var(--go-muted)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]",
  danger:
    "bg-[var(--go-danger-solid)] text-white hover:bg-red-700 dark:hover:bg-rose-700 shadow-2xs",
};

export function IconButton({
  variant = "ghost",
  size = "md",
  loading = false,
  icon,
  disabled,
  type = "button",
  className,
  ...rest
}: IconButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        "go-tactile inline-flex shrink-0 items-center justify-center rounded-lg",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)] focus-visible:ring-offset-2",
        "disabled:pointer-events-none disabled:opacity-50",
        ICON_SIZE_CLASSES[size],
        ICON_VARIANT_CLASSES[variant],
        className
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        icon
      )}
    </button>
  );
}
