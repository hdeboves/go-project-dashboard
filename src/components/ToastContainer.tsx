"use client";

import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ToastDetail } from "@/lib/toast";

export function ToastContainer() {
  const [toasts, setToasts] = useState<ToastDetail[]>([]);
  const [exitingIds, setExitingIds] = useState<Set<string>>(() => new Set());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const exitTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    if (exitTimersRef.current.has(id)) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      return;
    }

    setExitingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });

    const exitTimer = setTimeout(() => {
      exitTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
      setExitingIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 140);
    exitTimersRef.current.set(id, exitTimer);
  }, []);

  const scheduleDismiss = useCallback(
    (toast: ToastDetail) => {
      if (exitTimersRef.current.has(toast.id)) return;
      const existing = timersRef.current.get(toast.id);
      if (existing) clearTimeout(existing);
      const delay =
        toast.durationMs ?? (toast.action || toast.type === "error" ? 6000 : 4200);
      const timer = setTimeout(() => {
        dismiss(toast.id);
      }, delay);
      timersRef.current.set(toast.id, timer);
    },
    [dismiss]
  );

  const pauseDismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    const exitTimers = exitTimersRef.current;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<ToastDetail>).detail;
      if (!detail?.message) return;
      setToasts((prev) => [...prev.slice(-3), detail]);
      scheduleDismiss(detail);
    };
    window.addEventListener("go:toast", handler);
    return () => {
      window.removeEventListener("go:toast", handler);
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      for (const timer of exitTimers.values()) {
        clearTimeout(timer);
      }
      exitTimers.clear();
    };
  }, [scheduleDismiss]);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[70] flex flex-col gap-2 sm:right-5 sm:bottom-5 sm:left-auto sm:w-96">
      {toasts.map((t) => {
        const isExiting = exitingIds.has(t.id);
        return (
          <div
            key={t.id}
            role={t.type === "error" ? "alert" : "status"}
            aria-live={t.type === "error" ? "assertive" : "polite"}
            onMouseEnter={() => pauseDismiss(t.id)}
            onMouseLeave={() => scheduleDismiss(t)}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-[var(--go-surface-elevated)] px-3.5 py-2.5 text-xs font-medium text-[var(--go-text)] shadow-xl backdrop-blur-md ${
              isExiting ? "animate-toast-out" : "animate-toast-in"
            } ${
              t.type === "error"
                ? "border-rose-600/35 bg-[var(--go-danger-container)] text-[var(--go-danger-on-container)]"
                : t.type === "info"
                  ? "border-indigo-500/30"
                  : "border-emerald-600/30"
            }`}
          >
            {t.type === "error" ? (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--go-danger)]"
                aria-hidden="true"
              />
            ) : t.type === "info" ? (
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--go-primary)]"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--go-success)]"
                aria-hidden="true"
              />
            )}
            <span className="go-tabular flex-1 leading-relaxed tabular-nums">
              {t.message}
            </span>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action?.onClick();
                  dismiss(t.id);
                }}
                className="shrink-0 select-none rounded-lg bg-[var(--go-primary-container)] px-2.5 py-1 text-[11px] font-bold text-[var(--go-primary-on-container)] transition-[filter,transform] duration-150 ease-out-quint hover:brightness-95 active:scale-[0.97]"
              >
                {t.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Fermer la notification"
              className="rounded-md p-1 text-[var(--go-muted)] transition-[background-color,color,transform] duration-150 ease-out-quint hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)] active:scale-[0.94]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
