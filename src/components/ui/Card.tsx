"use client";

import type React from "react";
import { cn } from "@/components/ui/cn";

export type CardVariant = "default" | "elevated" | "outlined" | "interactive";
export type CardPadding = "none" | "sm" | "md" | "lg";

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  variant?: CardVariant;
  padding?: CardPadding;
  as?: "div" | "section" | "article" | "aside";
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "go-card",
  elevated:
    "bg-[var(--go-surface-elevated)] border border-[var(--go-border-strong)] shadow-md",
  outlined: "bg-transparent border border-[var(--go-border-strong)]",
  interactive: "go-card go-card-interactive cursor-pointer",
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-3.5",
  md: "p-5",
  lg: "p-6",
};

export function Card({
  variant = "default",
  padding = "md",
  as: Tag = "div",
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <Tag
      className={cn(
        "rounded-2xl",
        VARIANT_CLASSES[variant],
        PADDING_CLASSES[padding],
        className
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export interface CardHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function CardHeader({
  title,
  subtitle,
  actions,
  className,
}: CardHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3",
        className
      )}
    >
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-[var(--go-text)]">{title}</h2>
        {subtitle ? (
          <p className="mt-0.5 text-xs text-[var(--go-muted)]">{subtitle}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function CardBody({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("mt-3", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardFooter({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--go-border)] pt-3",
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
