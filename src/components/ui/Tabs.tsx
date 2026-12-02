"use client";

import type React from "react";
import { useRef } from "react";
import { cn } from "@/components/ui/cn";

export interface TabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  variant?: "underline" | "segmented";
  ariaLabel?: string;
  className?: string;
}

export function Tabs({
  items,
  value,
  onChange,
  variant = "segmented",
  ariaLabel = "Navigation par onglets",
  className,
}: TabsProps) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const moveFocus = (targetIndex: number) => {
    const item = items[targetIndex];
    if (!item || item.disabled) return;
    buttonRefs.current[targetIndex]?.focus();
    onChange(item.id);
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (items.length === 0) return;

    const findNextEnabled = (start: number, step: 1 | -1): number => {
      let cursor = start;
      for (let i = 0; i < items.length; i++) {
        cursor = (cursor + step + items.length) % items.length;
        if (!items[cursor]?.disabled) return cursor;
      }
      return index;
    };

    if (e.key === "ArrowRight") {
      e.preventDefault();
      moveFocus(findNextEnabled(index, 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      moveFocus(findNextEnabled(index, -1));
    } else if (e.key === "Home") {
      e.preventDefault();
      const first = items.findIndex((i) => !i.disabled);
      if (first >= 0) moveFocus(first);
    } else if (e.key === "End") {
      e.preventDefault();
      for (let i = items.length - 1; i >= 0; i--) {
        if (!items[i]?.disabled) {
          moveFocus(i);
          break;
        }
      }
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "no-scrollbar flex max-w-full items-center overflow-x-auto",
        variant === "segmented"
          ? "gap-1 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-1"
          : "gap-1 border-b border-[var(--go-border)]",
        className
      )}
    >
      {items.map((item, index) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={item.disabled}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={cn(
              "go-tactile inline-flex shrink-0 items-center gap-1.5 font-semibold whitespace-nowrap",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)]",
              "disabled:pointer-events-none disabled:opacity-45",
              variant === "segmented"
                ? cn(
                    "min-h-8 rounded-lg px-3 py-1.5 text-xs",
                    active
                      ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-2xs ring-1 ring-[var(--go-border)]"
                      : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
                  )
                : cn(
                    "-mb-px min-h-9 border-b-2 px-3 py-2 text-xs sm:text-[13px]",
                    active
                      ? "border-[var(--go-primary)] text-[var(--go-text)]"
                      : "border-transparent text-[var(--go-muted)] hover:border-[var(--go-border-strong)] hover:text-[var(--go-text)]"
                  )
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined ? (
              <span
                className={cn(
                  "go-tabular tabular-nums rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold",
                  active
                    ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                    : "bg-[var(--go-surface-subtle)] text-[var(--go-muted)]"
                )}
              >
                {item.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
