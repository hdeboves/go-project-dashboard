"use client";

import React, { useId } from "react";
import { cn } from "@/components/ui/cn";
import {
  FormFieldLayout,
  getFormFieldDescribedBy,
} from "@/components/ui/FormField";

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  containerClassName?: string;
}

export function Textarea({
  id,
  label,
  hint,
  error,
  rows = 3,
  required,
  containerClassName,
  className,
  ...rest
}: TextareaProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const describedBy = getFormFieldDescribedBy(textareaId, hint, error);

  return (
    <FormFieldLayout
      id={textareaId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      containerClassName={containerClassName}
    >
      <textarea
        id={textareaId}
        rows={rows}
        required={required}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy}
        className={cn(
          "w-full rounded-lg border bg-[var(--go-surface)] px-3 py-2 text-sm text-[var(--go-text)]",
          "placeholder:text-[var(--go-muted)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)]",
          "disabled:cursor-not-allowed disabled:opacity-50",
          error
            ? "border-[var(--go-danger)]"
            : "border-[var(--go-border-strong)]",
          className
        )}
        {...rest}
      />
    </FormFieldLayout>
  );
}
