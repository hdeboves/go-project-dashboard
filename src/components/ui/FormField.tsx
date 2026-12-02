"use client";

import type React from "react";
import { cn } from "@/components/ui/cn";

export interface FormFieldLayoutProps {
  id: string;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  containerClassName?: string;
  children: React.ReactNode;
}

export function getFormFieldDescribedBy(
  id: string,
  hint?: string,
  error?: string
): string | undefined {
  const ids: string[] = [];
  if (error) ids.push(`${id}-error`);
  if (hint) ids.push(`${id}-hint`);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

export function FormFieldLayout({
  id,
  label,
  hint,
  error,
  required,
  containerClassName,
  children,
}: FormFieldLayoutProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", containerClassName)}>
      {label ? (
        <label
          htmlFor={id}
          className="text-xs font-semibold text-[var(--go-text-secondary)]"
        >
          {label}
          {required ? (
            <span className="ml-0.5 text-[var(--go-danger)]" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-[11px] font-medium text-[var(--go-danger)]"
        >
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className="text-[11px] text-[var(--go-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
