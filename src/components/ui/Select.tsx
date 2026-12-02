"use client";

import { ChevronDown } from "lucide-react";
import React, { useId } from "react";
import { cn } from "@/components/ui/cn";
import {
  FormFieldLayout,
  getFormFieldDescribedBy,
} from "@/components/ui/FormField";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options?: SelectOption[];
  placeholder?: string;
  containerClassName?: string;
}

export function Select({
  id,
  label,
  hint,
  error,
  options,
  placeholder,
  required,
  containerClassName,
  className,
  children,
  ...rest
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const describedBy = getFormFieldDescribedBy(selectId, hint, error);

  return (
    <FormFieldLayout
      id={selectId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      containerClassName={containerClassName}
    >
      <div className="relative">
        <select
          id={selectId}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            "min-h-10 w-full appearance-none rounded-lg border bg-[var(--go-surface)] py-2 pr-8 pl-3 text-sm text-[var(--go-text)]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)]",
            "disabled:cursor-not-allowed disabled:opacity-50",
            error
              ? "border-[var(--go-danger)]"
              : "border-[var(--go-border-strong)]",
            className
          )}
          {...rest}
        >
          {placeholder ? (
            <option value="" disabled={Boolean(required)}>
              {placeholder}
            </option>
          ) : null}
          {options
            ? options.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  disabled={opt.disabled}
                >
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[var(--go-muted)]"
          aria-hidden="true"
        />
      </div>
    </FormFieldLayout>
  );
}
