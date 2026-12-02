"use client";

import { Loader2 } from "lucide-react";
import type React from "react";
import { cn } from "@/components/ui/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "tonal";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  iconPosition?: "left" | "right";
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-8 px-2.5 py-1.5 text-xs",
  md: "min-h-9 px-3.5 py-2 text-xs sm:text-[13px]",
  lg: "min-h-11 px-5 py-2.5 text-sm",
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "go-btn-primary",
  secondary:
    "border border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)] shadow-2xs",
  tonal:
    "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)] hover:brightness-95 dark:hover:brightness-110",
  ghost:
    "text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]",
  danger:
    "bg-[var(--go-danger-solid)] text-white hover:bg-red-700 dark:hover:bg-rose-700 shadow-2xs",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  iconPosition = "left",
  disabled,
  type = "button",
  className,
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  const spinner = (
    <Loader2
      className="h-3.5 w-3.5 shrink-0 animate-spin"
      aria-hidden="true"
    />
  );

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        "go-tactile inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap select-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)] focus-visible:ring-offset-2",
        "disabled:pointer-events-none disabled:opacity-50",
        SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        className
      )}
      {...rest}
    >
      {loading ? spinner : iconPosition === "left" ? icon : null}
      {children}
      {!loading && iconPosition === "right" ? icon : null}
    </button>
  );
}
