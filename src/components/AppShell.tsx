"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  BookUser,
  Calendar,
  ChevronDown,
  Eye,
  FileSpreadsheet,
  FolderGit2,
  GanttChartSquare,
  Home,
  LayoutGrid,
  LogIn,
  Menu,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Presentation,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AvatarDisplay } from "@/components/AvatarDisplay";
import { CommandPalette } from "@/components/CommandPalette";
import { NotificationBell } from "@/components/NotificationBell";
import { ProjectShareModal } from "@/components/ProjectShareModal";
import { ProjectSwitcherCombobox } from "@/components/ProjectSwitcherCombobox";
import {
  ShellContext,
  type ShellStatus,
  type WorkspaceTab,
} from "@/components/ShellContext";
import { ToastContainer } from "@/components/ToastContainer";
import { SkeletonCard } from "@/components/ui";
import { WorkspaceQuickBar, WorkspaceSidePanel } from "@/components/workspace";
import {
  getTabCache,
  invalidateTabCachePrefix,
  prefetchTabData,
  setTabCache,
  warmProjectTabs,
} from "@/lib/client/tab-cache";
import { showToast } from "@/lib/toast";

const NAV_PILOTAGE = [
  { href: "/", label: "Fiche projet", icon: Home },
  { href: "/retroplanning", label: "Tâches & Planning", icon: GanttChartSquare },
  { href: "/talents", label: "Talents & Prod", icon: Sparkles },
  { href: "/calendar", label: "Agenda", icon: Calendar },
] as const;

const NAV_FINANCE_DOCS = [
  { href: "/budget", label: "Budget", icon: FileSpreadsheet },
  { href: "/drive", label: "Fichiers Drive", icon: FolderGit2 },
  { href: "/meetings", label: "Comptes rendus", icon: Mic },
] as const;

const NAV_CLIENT = [
  { href: "/weeklys", label: "Weeklys Clients", icon: Presentation },
  { href: "/reporting", label: "Reporting Bilan", icon: BarChart3 },
] as const;

const PAGE_TITLES: Record<string, string> = {
  "/": "Fiche projet",
  "/projects": "Vue d'ensemble (Tous les projets)",
  "/retroplanning": "Tâches & Planning",
  "/talents": "Talents & Prod",
  "/directory": "Annuaire & URSSAF",
  "/budget": "Budget",
  "/drive": "Fichiers Drive",
  "/meetings": "Comptes rendus · Krisp & Meet",
  "/calendar": "Agenda & Rappels",
  "/weeklys": "Weeklys Clients",
  "/reporting": "Reporting Bilan",
  "/settings": "Paramètres",
  "/profile": "Mon profil & Modèles",
  "/team": "Équipe & Administration",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [status, setStatus] = useState<ShellStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [activeWorkspaceTab, setActiveWorkspaceTab] =
    useState<WorkspaceTab>("overview");
  const [isMac, setIsMac] = useState(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "Escape" && mobileOpen) {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  useEffect(() => {
    let active = true;
    const syncPrefs = async () => {
      await Promise.resolve();
      if (!active) return;
      const isDark = document.documentElement.classList.contains("dark");
      setTheme(isDark ? "dark" : "light");
      setIsMac(
        /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
      );
      try {
        if (localStorage.getItem("go-sidebar-collapsed") === "1") {
          setSidebarCollapsed(true);
        }
      } catch {
        // ignore storage errors
      }
    };
    void syncPrefs();
    return () => {
      active = false;
    };
  }, []);

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("go-sidebar-collapsed", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  function toggleTheme(next: "light" | "dark") {
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.style.colorScheme = next;
    try {
      localStorage.setItem("go-theme", next);
    } catch {
      // ignore storage errors
    }
  }

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/shell/status", { cache: "no-store" });
      if (res.ok && mountedRef.current) {
        const data = (await res.json()) as ShellStatus;
        setStatus(data);
        setTabCache("shell:status", data);
        if (data.activeProjectId) {
          warmProjectTabs(data.activeProjectId);
        }
      }
    } catch {
      // ignore transient errors
    } finally {
      if (mountedRef.current) {
        setStatusLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      const cachedShell = getTabCache<ShellStatus>("shell:status");
      if (cachedShell) {
        setStatus(cachedShell);
        setStatusLoading(false);
        if (cachedShell.activeProjectId) {
          warmProjectTabs(cachedShell.activeProjectId);
        }
      }
      // Prefetch primary Next.js routes when idle so tab clicks are instant
      for (const route of [
        "/",
        "/retroplanning",
        "/budget",
        "/drive",
        "/meetings",
        "/calendar",
        "/projects",
      ]) {
        router.prefetch(route);
      }
      await loadStatus();
    };
    void init();

    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ skipSelf?: boolean }>).detail;
      if (detail?.skipSelf) return;
      invalidateTabCachePrefix("budget:");
      invalidateTabCachePrefix("projects:");
      void loadStatus();
    };
    window.addEventListener("go:shell-refresh", handler);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("project-hub-sync");
        channelRef.current = bc;
        bc.onmessage = (event) => {
          if (event.data?.type === "refresh") {
            void loadStatus();
            router.refresh();
          }
        };
      } catch {
        bc = null;
      }
    }

    return () => {
      active = false;
      window.removeEventListener("go:shell-refresh", handler);
      if (bc) {
        bc.close();
        channelRef.current = null;
      }
    };
  }, [loadStatus, router]);

  const handleProjectChange = useCallback(
    async (projectId: string) => {
      if (!projectId) return;
      const picked = status?.projects.find((p) => p.id === projectId) ?? null;
      if (picked) {
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                activeProjectId: picked.id,
                activeProject: picked,
              }
            : prev
        );
      }
      setSwitching(true);
      try {
        const res = await fetch("/api/shell/active-project", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId }),
        });
        if (res.ok) {
          if (picked) {
            showToast(`Projet actif : ${picked.client} — ${picked.nomJeu}`);
          }
          await loadStatus();
          router.refresh();
          window.dispatchEvent(
            new CustomEvent("go:shell-refresh", { detail: { skipSelf: true } })
          );
          channelRef.current?.postMessage({ type: "refresh", projectId });
        }
      } finally {
        setSwitching(false);
      }
    },
    [status?.projects, loadStatus, router]
  );

  const shellContextValue = useMemo(
    () => ({
      status,
      loading: statusLoading,
      refreshShell: loadStatus,
      selectProject: handleProjectChange,
      workspaceOpen,
      setWorkspaceOpen,
      activeWorkspaceTab,
      setActiveWorkspaceTab,
    }),
    [
      status,
      statusLoading,
      loadStatus,
      handleProjectChange,
      workspaceOpen,
      activeWorkspaceTab,
    ]
  );

  const activeProject = status?.activeProject ?? null;
  const settingsActive = pathname === "/settings";
  const projectsActive = pathname === "/projects";
  const allConnected = Boolean(
    status?.googleConnected && status?.geminiConfigured
  );
  const currentPageTitle = PAGE_TITLES[pathname] ?? "Espace Projet";
  const notificationsEnabled =
    !statusLoading &&
    Boolean(status && (!status.authRequired || status.currentUser));
  const showAuthGate =
    !statusLoading &&
    Boolean(status?.authRequired) &&
    !status?.currentUser &&
    pathname !== "/settings";

  // Prevent unauthenticated 401 fetches from children/NotificationBell while /api/shell/status settles
  if (statusLoading && pathname !== "/settings") {
    return (
      <ShellContext.Provider value={shellContextValue}>
        <div className="go-studio-canvas flex min-h-screen items-center justify-center bg-[var(--go-bg)] px-4 py-12 text-[var(--go-text)]">
          <div className="w-full max-w-md space-y-4">
            <SkeletonCard />
          </div>
          <ToastContainer />
        </div>
      </ShellContext.Provider>
    );
  }

  if (showAuthGate) {
    return (
      <ShellContext.Provider value={shellContextValue}>
        <div className="go-studio-canvas flex min-h-screen flex-col items-center justify-center px-4 py-12 text-[var(--go-text)]">
          <div className="go-card w-full max-w-md rounded-2xl p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-600 text-base font-extrabold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_20px_-6px_rgba(79,70,229,0.6)]">
              GL
            </div>
            <h1 className="mt-4 text-xl font-bold tracking-tight text-[var(--go-text)]">
              GO L&apos;Intrus
            </h1>
            <p className="mt-1 font-mono text-[11px] font-medium tracking-wide text-[var(--go-primary)] uppercase">
              Studio Ops · GamersOrigin &amp; L&apos;Intrus
            </p>
            <p className="mt-4 text-sm text-[var(--go-text-secondary)]">
              Connectez-vous avec votre compte Google Workspace pour accéder à
              vos projets, budgets, factures et brouillons Gmail personnels.
            </p>
            <a
              href="/api/auth/google/start"
              className="go-btn-primary go-tactile mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Se connecter avec Google Workspace
            </a>
            <p className="mt-4 text-[11px] text-[var(--go-muted)]">
              Accès réservé aux adresses{" "}
              <span className="font-mono">@gamersorigin.com</span> et{" "}
              <span className="font-mono">@lintrus.fr</span>.
            </p>
          </div>
          <ToastContainer />
        </div>
      </ShellContext.Provider>
    );
  }

  function renderNavGroup(
    label: string,
    items: ReadonlyArray<{
      href: string;
      label: string;
      icon: typeof Home;
    }>
  ) {
    return (
      <div>
        <p
          className={`mb-1.5 px-2.5 font-mono text-[11px] font-semibold tracking-[0.08em] text-[var(--go-muted)] uppercase ${
            sidebarCollapsed ? "lg:hidden" : ""
          }`}
        >
          {label}
        </p>
        <div className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
            const showDriftDot =
              item.href === "/drive" && (status?.extDriftCount ?? 0) > 0;
            const showInvoiceBadge =
              item.href === "/budget" &&
              (status?.pendingInvoicesCount ?? 0) > 0;
            const showLateBadge =
              item.href === "/retroplanning" &&
              (status?.lateTasksCount ?? 0) > 0;

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                title={item.label}
                onMouseEnter={() =>
                  prefetchTabData(item.href, status?.activeProjectId ?? null)
                }
                onFocus={() =>
                  prefetchTabData(item.href, status?.activeProjectId ?? null)
                }
                onClick={() => setMobileOpen(false)}
                className={`group relative flex items-center rounded-xl px-2.5 py-2 text-[13px] transition-colors ${
                  sidebarCollapsed
                    ? "justify-between lg:justify-center lg:px-0"
                    : "justify-between"
                } ${
                  active
                    ? "go-nav-active font-semibold"
                    : "font-medium text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? "text-[var(--go-primary)]"
                        : "text-[var(--go-muted)] group-hover:text-[var(--go-text)]"
                    }`}
                    aria-hidden="true"
                  />
                  <span className={sidebarCollapsed ? "lg:hidden" : ""}>
                    {item.label}
                  </span>
                </span>
                {showDriftDot && (
                  <span
                    title={`${status?.extDriftCount} dossier(s) modifié(s) à republier dans l'espace client`}
                    className={`go-tabular rounded-md bg-[var(--go-success-container)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-success)] ${
                      sidebarCollapsed ? "lg:hidden" : ""
                    }`}
                  >
                    {status?.extDriftCount}
                  </span>
                )}
                {showInvoiceBadge && (
                  <span
                    title={`${status?.pendingInvoicesCount} facture(s) en attente de validation`}
                    className={`go-tabular rounded-md bg-[var(--go-warning-container)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-warning)] ${
                      sidebarCollapsed ? "lg:hidden" : ""
                    }`}
                  >
                    {status?.pendingInvoicesCount}
                  </span>
                )}
                {showLateBadge && (
                  <span
                    title={`${status?.lateTasksCount} tâche(s) en retard`}
                    className={`go-tabular rounded-md bg-[var(--go-danger-container)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-danger-on-container)] ${
                      sidebarCollapsed ? "lg:hidden" : ""
                    }`}
                  >
                    {status?.lateTasksCount}
                  </span>
                )}
                {sidebarCollapsed &&
                  (showDriftDot || showInvoiceBadge || showLateBadge) && (
                    <span
                      className={`hidden h-1.5 w-1.5 rounded-full lg:absolute lg:top-1.5 lg:right-2 lg:block ${
                        showLateBadge
                          ? "bg-[var(--go-danger)]"
                          : showInvoiceBadge
                            ? "bg-[var(--go-warning)]"
                            : "bg-[var(--go-success)]"
                      }`}
                    />
                  )}
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <ShellContext.Provider value={shellContextValue}>
      <div className="go-studio-canvas flex min-h-screen text-[var(--go-text)]">
        {/* Mobile Sidebar Backdrop */}
        {mobileOpen && (
          <div
            className="animate-backdrop-in fixed inset-0 z-40 bg-black/55 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}

        {/* Anchored Google Project App Left Rail */}
        <aside
          data-testid="anchored-sidebar"
          className={`go-sidebar-surface fixed inset-y-0 left-0 z-50 flex flex-col transition-[width,transform] duration-200 ease-out-quint lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 ${
            sidebarCollapsed ? "w-64 lg:w-[68px]" : "w-[260px]"
          } ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
        >
          {/* Brand + Collapse/Close */}
          <div
            className={`flex items-center px-3.5 pt-4 pb-3 ${
              sidebarCollapsed
                ? "justify-between lg:justify-center"
                : "justify-between"
            }`}
          >
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              title="GO L'Intrus — Pilotage de projets"
              className="group flex items-center gap-2.5"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-600 text-[11px] font-extrabold tracking-tight text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_12px_-3px_rgba(79,70,229,0.55)] transition-transform duration-150 group-hover:scale-[1.03]">
                GL
              </div>
              <div className={sidebarCollapsed ? "lg:hidden" : ""}>
                <span className="block text-[13.5px] leading-none font-bold tracking-tight text-[var(--go-text)]">
                  GO L&apos;Intrus
                </span>
                <span className="mt-1 block font-mono text-[11px] leading-none font-semibold tracking-[0.1em] text-[var(--go-muted)] uppercase">
                  Studio Ops
                </span>
              </div>
            </Link>

            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={
                sidebarCollapsed
                  ? "Déplier le menu gauche"
                  : "Réduire le menu gauche"
              }
              aria-label={
                sidebarCollapsed
                  ? "Déplier le menu gauche"
                  : "Réduire le menu gauche"
              }
              className={`hidden rounded-lg p-1.5 text-[var(--go-muted)] transition-colors hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)] lg:inline-flex ${
                sidebarCollapsed ? "lg:hidden" : ""
              }`}
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg p-2 text-[var(--go-muted)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)] lg:hidden"
              aria-label="Fermer le menu"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Expand button when collapsed on desktop */}
          {sidebarCollapsed && (
            <div className="hidden justify-center px-2 pb-2 lg:flex">
              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                title="Déplier le menu gauche"
                aria-label="Déplier le menu gauche"
                className="rounded-lg p-1.5 text-[var(--go-muted)] transition-colors hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Global Level: All Projects Overview + Prominent + Nouveau projet CTA */}
          <div className="space-y-1.5 px-2.5 pb-2.5">
            <Link
              href="/projects?new=1"
              onClick={() => setMobileOpen(false)}
              title="Créer un nouveau projet"
              data-testid="nav-new-project-cta"
              className={`go-btn-primary go-tactile flex items-center rounded-xl px-3 py-2 text-[13px] font-semibold ${
                sidebarCollapsed
                  ? "justify-center lg:px-0"
                  : "justify-center gap-2"
              }`}
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className={sidebarCollapsed ? "lg:hidden" : ""}>
                Nouveau projet
              </span>
            </Link>

            <Link
              href="/projects"
              prefetch
              onMouseEnter={() => prefetchTabData("/projects", null)}
              onFocus={() => prefetchTabData("/projects", null)}
              onClick={() => setMobileOpen(false)}
              title="Vue d'ensemble (tous les projets)"
              data-testid="nav-portfolio-overview"
              className={`flex items-center rounded-xl px-2.5 py-2 text-[13px] transition-colors ${
                sidebarCollapsed
                  ? "justify-between lg:justify-center lg:px-0"
                  : "justify-between"
              } ${
                projectsActive
                  ? "go-nav-active font-semibold"
                  : "font-medium text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <LayoutGrid
                  className={`h-4 w-4 shrink-0 ${
                    projectsActive
                      ? "text-[var(--go-primary)]"
                      : "text-[var(--go-muted)]"
                  }`}
                  aria-hidden="true"
                />
                <span className={sidebarCollapsed ? "lg:hidden" : ""}>
                  Vue d&apos;ensemble
                </span>
              </span>
              <span
                className={`go-tabular rounded-md bg-[var(--go-surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-text-secondary)] ring-1 ring-[var(--go-border)] ${
                  sidebarCollapsed ? "lg:hidden" : ""
                }`}
              >
                {status?.projects.length ?? 0}
              </span>
            </Link>
          </div>

          {/* Workspace Project Switcher */}
          <div className={`px-2.5 pb-3.5 ${sidebarCollapsed ? "lg:hidden" : ""}`}>
            <div className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-2">
              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-[var(--go-muted)] uppercase">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.75)]" />
                  Projet actif
                </span>
                {activeProject && (
                  <span className="go-tabular rounded bg-[var(--go-primary-container)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-primary-on-container)]">
                    {activeProject.codeProjet}
                  </span>
                )}
              </div>
              <ProjectSwitcherCombobox
                projects={status?.projects ?? []}
                activeProjectId={status?.activeProjectId ?? null}
                disabled={switching}
                onSelect={handleProjectChange}
              />
            </div>
          </div>

          {/* Grouped Project Navigation */}
          <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-1">
            {renderNavGroup("Pilotage", NAV_PILOTAGE)}
            {renderNavGroup("Finance & Docs", NAV_FINANCE_DOCS)}
            {renderNavGroup("Livrables Client", NAV_CLIENT)}
          </nav>

          {/* Footer: Annuaire & URSSAF, Équipe & Admin, Profil, Paramètres, PROD protégé */}
          <div className="space-y-0.5 border-t border-[var(--go-border)] p-2.5">
            <Link
              href="/directory"
              title="Annuaire Influenceurs, Créateurs UEFN, Prestataires & Coffre URSSAF"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center rounded-xl px-2.5 py-2 text-[13px] transition-colors ${
                sidebarCollapsed
                  ? "justify-between lg:justify-center lg:px-0"
                  : "justify-between"
              } ${
                pathname === "/directory"
                  ? "go-nav-active font-semibold"
                  : "font-medium text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <BookUser
                  className={`h-4 w-4 shrink-0 ${
                    pathname === "/directory"
                      ? "text-[var(--go-primary)]"
                      : "text-[var(--go-muted)]"
                  }`}
                  aria-hidden="true"
                />
                <span className={`truncate ${sidebarCollapsed ? "lg:hidden" : ""}`}>
                  Annuaire &amp; URSSAF
                </span>
              </span>
            </Link>

            <Link
              href="/team"
              title="Annuaire équipe, rôles admin & backups hebdomadaires"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center rounded-xl px-2.5 py-2 text-[13px] transition-colors ${
                sidebarCollapsed
                  ? "justify-between lg:justify-center lg:px-0"
                  : "justify-between"
              } ${
                pathname === "/team"
                  ? "go-nav-active font-semibold"
                  : "font-medium text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Users
                  className={`h-4 w-4 shrink-0 ${
                    pathname === "/team"
                      ? "text-[var(--go-primary)]"
                      : "text-[var(--go-muted)]"
                  }`}
                  aria-hidden="true"
                />
                <span className={`truncate ${sidebarCollapsed ? "lg:hidden" : ""}`}>
                  Équipe &amp; Admin
                </span>
              </span>
            </Link>

            <Link
              href="/profile"
              title="Mon profil, avatar & modèles vierges"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center rounded-xl px-2.5 py-2 text-[13px] transition-colors ${
                sidebarCollapsed
                  ? "justify-between lg:justify-center lg:px-0"
                  : "justify-between"
              } ${
                pathname === "/profile"
                  ? "go-nav-active font-semibold"
                  : "font-medium text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {status?.currentUser ? (
                  <AvatarDisplay
                    avatarId={status.currentUser.avatarId}
                    avatarBg={status.currentUser.avatarBg}
                    size="xs"
                  />
                ) : (
                  <UserCircle2
                    className="h-4 w-4 shrink-0 text-[var(--go-muted)]"
                    aria-hidden="true"
                  />
                )}
                <span className={`truncate ${sidebarCollapsed ? "lg:hidden" : ""}`}>
                  {status?.currentUser
                    ? status.currentUser.name
                    : "Profil & Avatar"}
                </span>
              </span>
            </Link>

            <Link
              href="/settings"
              title="Paramètres"
              onClick={() => setMobileOpen(false)}
              className={`relative flex items-center rounded-xl px-2.5 py-2 text-[13px] transition-colors ${
                sidebarCollapsed
                  ? "justify-between lg:justify-center lg:px-0"
                  : "justify-between"
              } ${
                settingsActive
                  ? "go-nav-active font-semibold"
                  : "font-medium text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Settings
                  className={`h-4 w-4 shrink-0 ${
                    settingsActive
                      ? "text-[var(--go-primary)]"
                      : "text-[var(--go-muted)]"
                  }`}
                  aria-hidden="true"
                />
                <span className={sidebarCollapsed ? "lg:hidden" : ""}>
                  Paramètres
                </span>
              </span>
              <span
                data-testid="google-status-pill"
                title={
                  allConnected
                    ? `Connecté (${status?.googleEmail ?? "Google + IA"})`
                    : "Configuration à terminer"
                }
                className={`h-2 w-2 rounded-full ${
                  allConnected
                    ? "bg-[var(--go-success)] shadow-[0_0_6px_rgba(16,185,129,0.7)]"
                    : "bg-[var(--go-warning)]"
                } ${sidebarCollapsed ? "lg:absolute lg:top-1.5 lg:right-2" : ""}`}
              />
            </Link>

            <div
              data-testid="sandbox-mode-badge"
              title="Vos dossiers de production existants sont strictement protégés."
              className={`mt-1.5 flex items-center gap-2 rounded-lg bg-[var(--go-success-container)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--go-success)] ${
                sidebarCollapsed ? "lg:justify-center lg:px-0" : ""
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className={`truncate ${sidebarCollapsed ? "lg:hidden" : ""}`}>
                {activeProject?.isSandbox
                  ? "Mode pilote · PROD protégé"
                  : "PROD protégé"}
              </span>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Unified Google Workspace Topbar (390px-safe) */}
          <header className="go-topbar-surface sticky top-0 z-30 px-3 py-2 sm:px-6 lg:px-8">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 sm:gap-3">
              {/* Left: Mobile Menu + Active Project Context + Breadcrumb */}
              <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] lg:hidden"
                  aria-label="Ouvrir le menu"
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </button>

                {activeProject &&
                  pathname !== "/projects" &&
                  pathname !== "/settings" &&
                  pathname !== "/team" &&
                  pathname !== "/profile" && (
                    <>
                      {(status?.projects.length ?? 0) > 1 ? (
                        <>
                          <div
                            className={`relative inline-flex min-w-0 max-w-[140px] shrink items-center sm:max-w-[240px] ${
                              sidebarCollapsed ? "" : "lg:hidden"
                            }`}
                          >
                            <select
                              aria-label="Changer de projet rapidement"
                              data-testid="topbar-project-switcher"
                              value={
                                status?.activeProjectId ?? activeProject.id
                              }
                              disabled={switching}
                              onChange={(e) =>
                                void handleProjectChange(e.target.value)
                              }
                              title="Basculer instantanément d'un projet à l'autre"
                              className="w-full appearance-none truncate rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] py-1.5 pr-6 pl-2.5 text-xs font-semibold text-[var(--go-text)] transition-colors hover:border-[var(--go-primary)] focus-visible:ring-2 focus-visible:ring-[var(--go-primary)] focus:outline-none disabled:opacity-60"
                            >
                              {(status?.projects ?? []).map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.client} · {p.nomJeu} ({p.codeProjet})
                                </option>
                              ))}
                            </select>
                            <ChevronDown
                              className="pointer-events-none absolute top-1/2 right-1.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--go-muted)]"
                              aria-hidden="true"
                            />
                          </div>
                          {!sidebarCollapsed && (
                            <Link
                              href="/"
                              className="hidden items-center gap-2 font-medium text-[var(--go-text-secondary)] hover:text-[var(--go-text)] lg:inline-flex"
                            >
                              <span className="max-w-[200px] truncate">
                                {activeProject.client} · {activeProject.nomJeu}
                              </span>
                              <span className="go-tabular rounded bg-[var(--go-surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-text-secondary)] ring-1 ring-[var(--go-border)]">
                                {activeProject.codeProjet}
                              </span>
                            </Link>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setMobileOpen(true)}
                            className="inline-flex max-w-[115px] items-center gap-1 truncate rounded-md bg-[var(--go-surface-subtle)] px-2 py-1 text-[11px] font-semibold text-[var(--go-text)] ring-1 ring-[var(--go-border)] sm:hidden"
                            title={`Projet actif : ${activeProject.client} · ${activeProject.nomJeu}`}
                          >
                            <span className="truncate">
                              {activeProject.client}
                            </span>
                          </button>
                          <Link
                            href="/"
                            className="hidden max-w-[220px] truncate font-medium text-[var(--go-text-secondary)] hover:text-[var(--go-text)] sm:inline"
                          >
                            {activeProject.client} · {activeProject.nomJeu}
                          </Link>
                        </>
                      )}
                      <span className="hidden text-[var(--go-muted)] sm:inline">
                        /
                      </span>
                    </>
                  )}
                <span className="truncate font-semibold text-[var(--go-text)]">
                  {currentPageTitle}
                </span>
              </div>

              {/* Right: Omnibox + Workspace QuickBar + Side Panel Toggle + Bell + Share + Theme + Settings + Profile */}
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {activeProject &&
                  status?.activeProjectAccess?.accessRole === "VIEWER" && (
                    <span
                      title="Vous disposez d'un accès en lecture seule sur ce projet"
                      className="hidden items-center gap-1 rounded-full bg-[var(--go-warning-container)] px-2.5 py-1 text-[11px] font-semibold text-[var(--go-warning)] md:inline-flex"
                    >
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      Vue seule
                    </span>
                  )}

                {/* Google-style Omnibox Trigger */}
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  aria-label="Recherche rapide (Ctrl+K)"
                  data-testid="quick-search-btn"
                  title="Recherche rapide (Ctrl+K)"
                  className="go-tactile inline-flex h-8 items-center gap-2 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 text-xs text-[var(--go-muted)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)] md:min-w-[180px] md:justify-between lg:min-w-[220px]"
                >
                  <span className="flex items-center gap-2">
                    <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden md:inline">Rechercher…</span>
                  </span>
                  <kbd className="hidden rounded bg-[var(--go-surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--go-text-secondary)] ring-1 ring-[var(--go-border)] lg:inline">
                    {isMac ? "⌘K" : "Ctrl K"}
                  </kbd>
                </button>

                {/* Topbar Workspace QuickBar (sm+) */}
                <WorkspaceQuickBar />

                {/* Workspace Side Panel Toggle */}
                <button
                  type="button"
                  data-testid="workspace-panel-toggle"
                  onClick={() => setWorkspaceOpen(!workspaceOpen)}
                  aria-label="Panneau Google Workspace"
                  aria-pressed={workspaceOpen}
                  title="Panneau contextuel Google Workspace"
                  className={`go-tactile inline-flex h-8 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                    workspaceOpen
                      ? "border-indigo-500/35 bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                      : "border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
                  }`}
                >
                  {workspaceOpen ? (
                    <PanelRightClose className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden xl:inline">Panneau</span>
                </button>

                <NotificationBell enabled={notificationsEnabled} />

                {activeProject &&
                  pathname !== "/projects" &&
                  pathname !== "/settings" &&
                  pathname !== "/team" &&
                  pathname !== "/profile" &&
                  status?.activeProjectAccess?.canManageMembers !== false && (
                    <button
                      type="button"
                      onClick={() => setShareOpen(true)}
                      aria-label="Partager ce projet"
                      title="Partager ce projet (vue ou gestion)"
                      data-testid="topbar-share-project-btn"
                      className="go-tactile inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2 text-xs font-medium text-[var(--go-text-secondary)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)] sm:px-2.5"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden md:inline">Partager</span>
                    </button>
                  )}

                <button
                  type="button"
                  data-testid="theme-switcher"
                  onClick={() => toggleTheme(theme === "dark" ? "light" : "dark")}
                  aria-label={
                    theme === "dark"
                      ? "Passer en mode clair"
                      : "Passer en mode sombre"
                  }
                  title={
                    theme === "dark"
                      ? "Passer en mode clair"
                      : "Passer en mode sombre"
                  }
                  className="go-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-muted)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)]"
                >
                  {theme === "dark" ? (
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>

                {!allConnected && (
                  <Link
                    href="/settings"
                    data-testid="gemini-status-pill"
                    className="hidden items-center rounded-lg bg-[var(--go-warning-container)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--go-warning)] ring-1 ring-amber-600/20 hover:brightness-95 sm:inline-flex"
                  >
                    Configurer
                  </Link>
                )}

                <Link
                  href="/profile"
                  data-testid="topbar-profile-link"
                  aria-label={
                    status?.currentUser
                      ? `Profil de ${status.currentUser.name}`
                      : "Se connecter et personnaliser mon avatar"
                  }
                  title={
                    status?.currentUser
                      ? `${status.currentUser.name} (${status.currentUser.email})`
                      : "Se connecter & personnaliser mon avatar"
                  }
                  className="go-tactile inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--go-border-strong)] bg-[var(--go-surface)] p-0.5 text-xs font-medium text-[var(--go-text)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[var(--go-primary)] md:pr-2.5"
                >
                  {status?.currentUser ? (
                    <>
                      <AvatarDisplay
                        avatarId={status.currentUser.avatarId}
                        avatarBg={status.currentUser.avatarBg}
                        size="xs"
                      />
                      <span className="hidden max-w-[100px] truncate md:inline">
                        {status.currentUser.name}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--go-surface-subtle)] text-[var(--go-muted)]">
                        <UserCircle2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="hidden md:inline">Connexion</span>
                    </>
                  )}
                </Link>
              </div>
            </div>
          </header>

          {/* Global CP Conflict Alert (only if real conflict) */}
          {status && status.cpConflictCount > 0 && activeProject && (
            <div
              role="alert"
              data-testid="global-cp-conflict-banner"
              className="border-b border-rose-600/25 bg-[var(--go-danger-container)] px-4 py-2 text-xs text-[var(--go-danger-on-container)] sm:px-6"
            >
              <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0 text-[var(--go-danger)]"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="go-tabular tabular-nums">
                      {status.cpConflictCount} facture(s) bloquée(s)
                    </strong>{" "}
                    (autre numéro de projet que CP {activeProject.codeProjet}).
                  </span>
                </div>
                <Link
                  href="/budget?tab=invoices"
                  className="shrink-0 font-semibold underline underline-offset-2 hover:opacity-80"
                >
                  Vérifier
                </Link>
              </div>
            </div>
          )}

          {/* Main Workspace Canvas */}
          <main className="flex-1 px-4 py-7 sm:px-6 lg:px-10">{children}</main>

          {/* Discreet Version & Build Timestamp Footer */}
          <footer
            data-testid="app-version-footer"
            className="border-t border-[var(--go-border)] px-4 py-2.5 sm:px-6 lg:px-10"
          >
            <div className="go-tabular mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--go-muted)]">
              <span>
                GO L&apos;Intrus · {process.env.NEXT_PUBLIC_APP_ENV ?? "Local"} ·
                v{process.env.NEXT_PUBLIC_APP_VERSION ?? "0.1.0"} (
                <span className="font-mono">
                  {process.env.NEXT_PUBLIC_APP_COMMIT ?? "dev"}
                </span>
                )
              </span>
              <span>
                Build du {process.env.NEXT_PUBLIC_BUILD_DATETIME ?? "—"} (heure
                de Paris)
              </span>
            </div>
          </footer>
        </div>

        <WorkspaceSidePanel />
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          projects={status?.projects ?? []}
          activeProjectId={status?.activeProjectId ?? null}
          onSelectProject={handleProjectChange}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        {activeProject && (
          <ProjectShareModal
            projectId={activeProject.id}
            projectLabel={`${activeProject.client} — ${activeProject.nomJeu} (Code projet ${activeProject.codeProjet})`}
            open={shareOpen}
            onClose={() => setShareOpen(false)}
            onChanged={() =>
              window.dispatchEvent(new CustomEvent("go:shell-refresh"))
            }
          />
        )}
        <ToastContainer />
      </div>
    </ShellContext.Provider>
  );
}
