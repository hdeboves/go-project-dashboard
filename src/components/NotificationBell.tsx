"use client";

import {
  Bell,
  CheckCheck,
  ExternalLink,
  FileText,
  Mic,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { showToast } from "@/lib/toast";

interface NotificationItem {
  id: string;
  projectId: string | null;
  projectLabel: string | null;
  type: string;
  title: string;
  message: string;
  actionUrl: string | null;
  driveUrl: string | null;
  read: boolean;
  createdAt: string;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return "À l'instant";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Il y a ${diffHours} h`;
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
  });
}

export function NotificationBell({ enabled = true }: { enabled?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [marking, setMarking] = useState(false);
  const seenIdsRef = useRef<Set<string> | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchNotifications = useCallback(
    async (announceNew = false) => {
      if (!enabled) return;
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as {
          unreadCount: number;
          notifications: NotificationItem[];
        };

        if (seenIdsRef.current === null) {
          seenIdsRef.current = new Set(json.notifications.map((n) => n.id));
        } else if (announceNew) {
          const freshUnread = json.notifications.filter(
            (n) => !n.read && !seenIdsRef.current!.has(n.id)
          );
          for (const n of freshUnread.slice(0, 2)) {
            showToast(n.title);
          }
          for (const n of json.notifications) {
            seenIdsRef.current.add(n.id);
          }
        }

        setUnreadCount(json.unreadCount);
        setItems(json.notifications);
      } catch {
        // ignore transient network errors
      }
    },
    [enabled]
  );

  useEffect(() => {
    if (!enabled) return;

    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await fetchNotifications(false);
    };
    void init();

    const onRefresh = () => {
      void fetchNotifications(true);
    };
    window.addEventListener("go:shell-refresh", onRefresh);
    const interval = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchNotifications(true);
    }, 30_000);

    const onVisibility = () => {
      if (!document.hidden) void fetchNotifications(true);
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      window.removeEventListener("go:shell-refresh", onRefresh);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(interval);
    };
  }, [enabled, fetchNotifications]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  async function markOneRead(id: string) {
    if (!enabled) return;
    const target = items.find((n) => n.id === id);
    if (!target || target.read) return;
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
  }

  async function markAllRead() {
    if (!enabled) return;
    setMarking(true);
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      });
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } finally {
      setMarking(false);
    }
  }

  async function handleOpenNotification(n: NotificationItem) {
    void markOneRead(n.id);
    if (n.projectId && enabled) {
      await fetch("/api/shell/active-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: n.projectId }),
      }).catch(() => undefined);
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
    }
    setOpen(false);
    if (n.actionUrl) {
      router.push(n.actionUrl);
    }
  }

  const visibleItems = items.filter((n) => !unreadOnly || !n.read);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="notification-bell-btn"
        onClick={() => {
          setOpen((v) => !v);
          if (enabled) void fetchNotifications(false);
        }}
        aria-label="Notifications"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Notifications (CR Krisp & alertes)"
        className="go-tactile relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-muted)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
      >
        <Bell className="h-3.5 w-3.5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-unread-badge"
            className="go-tabular absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--go-primary-solid)] px-1 font-mono text-[11px] font-bold tabular-nums text-white ring-2 ring-[var(--go-chrome)]"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Centre de notifications"
          data-testid="notification-popover"
          className="animate-popover-in fixed inset-x-3 top-14 z-50 w-auto overflow-hidden rounded-2xl border border-[var(--go-border-strong)] bg-[var(--go-surface-elevated)] text-[var(--go-text)] shadow-2xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-[var(--go-border)] px-4 py-3">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Filtrer les notifications">
              <button
                type="button"
                role="tab"
                aria-selected={!unreadOnly}
                onClick={() => setUnreadOnly(false)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  !unreadOnly
                    ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-2xs ring-1 ring-[var(--go-border)]"
                    : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
                }`}
              >
                Toutes
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={unreadOnly}
                onClick={() => setUnreadOnly(true)}
                className={`go-tabular rounded-md px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                  unreadOnly
                    ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                    : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
                }`}
              >
                Non lues ({unreadCount})
              </button>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={marking}
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--go-primary)] hover:underline disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Tout lire
              </button>
            )}
          </div>

          <div className="max-h-96 divide-y divide-[var(--go-border)] overflow-y-auto">
            {visibleItems.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Sparkles
                  className="mx-auto h-6 w-6 text-[var(--go-muted)]"
                  aria-hidden="true"
                />
                <p className="mt-2 text-xs font-semibold text-[var(--go-text)]">
                  {unreadOnly
                    ? "Tout est à jour !"
                    : "Aucune notification pour le moment"}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--go-muted)]">
                  Vos prochains comptes rendus Krisp enregistrés dans le Drive
                  apparaîtront ici.
                </p>
              </div>
            ) : (
              visibleItems.map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    if (n.actionUrl) void handleOpenNotification(n);
                    else void markOneRead(n.id);
                  }}
                  className={`cursor-pointer px-4 py-3 text-xs transition-colors hover:bg-[var(--go-surface-subtle)] ${
                    n.read
                      ? "bg-[var(--go-surface-elevated)]"
                      : "bg-[var(--go-primary-container)]/50"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        n.type === "KRISP_CR"
                          ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                          : "bg-[var(--go-surface-subtle)] text-[var(--go-text-secondary)]"
                      }`}
                    >
                      {n.type === "KRISP_CR" ? (
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {n.projectLabel && (
                            <span className="go-tabular mb-0.5 inline-block rounded bg-[var(--go-surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-text-secondary)] ring-1 ring-[var(--go-border)]">
                              {n.projectLabel}
                            </span>
                          )}
                          <p className="font-semibold text-[var(--go-text)]">
                            {n.title}
                          </p>
                        </div>
                        {!n.read && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void markOneRead(n.id);
                            }}
                            aria-label="Marquer cette notification comme lue"
                            title="Marquer comme lu"
                            className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--go-primary)] transition-transform hover:scale-125"
                          />
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--go-text-secondary)]">
                        {n.message}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--go-muted)]">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                        <div className="flex items-center gap-3">
                          {n.driveUrl && (
                            <a
                              href={n.driveUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => {
                                e.stopPropagation();
                                void markOneRead(n.id);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--go-success)] hover:underline"
                            >
                              Ouvrir Drive
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          )}
                          {n.actionUrl && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleOpenNotification(n);
                              }}
                              className="text-[11px] font-semibold text-[var(--go-primary)] hover:underline"
                            >
                              Voir
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-[var(--go-border)] bg-[var(--go-surface)] px-4 py-2.5 text-center">
            <Link
              href="/meetings"
              onClick={() => setOpen(false)}
              className="text-[11px] font-semibold text-[var(--go-text-secondary)] hover:text-[var(--go-primary)]"
            >
              Ouvrir tous les comptes rendus Krisp →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
