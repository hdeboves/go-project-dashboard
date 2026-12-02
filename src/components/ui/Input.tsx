"use client";

import React, { useId } from "react";
import { cn } from "@/components/ui/cn";
import {
  FormFieldLayout,
  getFormFieldDescribedBy,
} from "@/components/ui/FormField";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  tabular?: boolean;
  containerClassName?: string;
}

export function Input({
  id,
  label,
  hint,
  error,
  leftIcon,
  rightSlot,
  tabular = false,
  required,
  containerClassName,
  className,
  ...rest
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const describedBy = getFormFieldDescribedBy(inputId, hint, error);

  return (
    <FormFieldLayout
      id={inputId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      containerClassName={containerClassName}
    >
      <div className="relative flex items-center">
        {leftIcon ? (
          <span
            className="pointer-events-none absolute left-3 flex items-center text-[var(--go-muted)]"
            aria-hidden="true"
          >
            {leftIcon}
          </span>
        ) : null}
        <input
          id={inputId}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            "min-h-10 w-full rounded-lg border bg-[var(--go-surface)] px-3 py-2 text-sm text-[var(--go-text)]",
            "placeholder:text-[var(--go-muted)]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)]",
            "disabled:cursor-not-allowed disabled:opacity-50",
            error
              ? "border-[var(--go-danger)]"
              : "border-[var(--go-border-strong)]",
            leftIcon ? "pl-9" : "",
            rightSlot ? "pr-10" : "",
            tabular ? "font-mono tabular-nums" : "",
            className
          )}
          {...rest}
        />
        {rightSlot ? (
          <div className="absolute right-2 flex items-center">{rightSlot}</div>
        ) : null}
      </div>
    </FormFieldLayout>
  );
}
