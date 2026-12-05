"use client";

import {
  BarChart3,
  Calendar,
  CheckSquare,
  ExternalLink,
  FileSpreadsheet,
  FolderGit2,
  GanttChartSquare,
  Home,
  LayoutGrid,
  Lock,
  Mail,
  Mic,
  Moon,
  PanelRightOpen,
  Plus,
  Presentation,
  Receipt,
  Search,
  Settings,
  Sparkles,
  Sun,
  UploadCloud,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useShell } from "@/components/ShellContext";
import { Badge, IconButton, Modal } from "@/components/ui";

interface PaletteProject {
  id: string;
  codeProjet: string;
  client: string;
  nomJeu: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  projects: PaletteProject[];
  activeProjectId: string | null;
  onSelectProject: (projectId: string) => Promise<void>;
  theme: "light" | "dark";
  onToggleTheme: (next: "light" | "dark") => void;
}

type FilterCategory =
  | "all"
  | "projects"
  | "tasks"
  | "budget"
  | "drive"
  | "workspace";

const FILTER_CHIPS: Array<{ id: FilterCategory; label: string }> = [
  { id: "all", label: "Tous" },
  { id: "projects", label: "Projets" },
  { id: "tasks", label: "Tâches" },
  { id: "budget", label: "Budget" },
  { id: "drive", label: "Drive" },
  { id: "workspace", label: "Workspace" },
];

const QUICK_ACTIONS = [
  {
    href: "/retroplanning?mine=1",
    label: "Voir mes tâches",
    hint: "Tâches & Planning filtré sur mes tâches",
    category: "tasks" as const,
    icon: CheckSquare,
  },
  {
    href: "/retroplanning?new=1",
    label: "Ajouter une tâche",
    hint: "Planning & tâches",
    category: "tasks" as const,
    icon: Plus,
  },
  {
    href: "/",
    label: "Déposer un devis PDF",
    hint: "Fiche projet · synchro Drive 01.2",
    category: "budget" as const,
    icon: FileSpreadsheet,
  },
  {
    href: "/",
    label: "Déposer une facture PDF",
    hint: "Fiche projet · Pennylane & Drive 01.3",
    category: "budget" as const,
    icon: Receipt,
  },
  {
    href: "/retroplanning?tab=template",
    label: "Modèle vierge Rétroplanning",
    hint: "Personnaliser les tâches sans dates",
    category: "tasks" as const,
    icon: Sparkles,
  },
  {
    href: "/meetings",
    label: "Consulter / Importer un CR Krisp",
    hint: "Drive Comptes rendus",
    category: "drive" as const,
    icon: Mic,
  },
  {
    href: "/weeklys",
    label: "Préparer un Weekly Client",
    hint: "Slides & brouillon Gmail",
    category: "workspace" as const,
    icon: Presentation,
  },
  {
    href: "/drive",
    label: "Publier des livrables au client",
    hint: "Espace client Drive",
    category: "drive" as const,
    icon: UploadCloud,
  },
];

const NAV_COMMANDS = [
  {
    href: "/projects",
    label: "Vue d'ensemble (Tous les projets)",
    hint: "Portefeuille multi-projets, santé & marges",
    category: "projects" as const,
    icon: LayoutGrid,
  },
  {
    href: "/",
    label: "Fiche projet",
    hint: "Synthèse, brief, livrables, KPIs & priorités",
    category: "projects" as const,
    icon: Home,
  },
  {
    href: "/retroplanning",
    label: "Tâches & Planning",
    hint: "Vue Liste, Kanban & Gantt",
    category: "tasks" as const,
    icon: GanttChartSquare,
  },
  {
    href: "/talents",
    label: "Talents & Prod (Pipeline)",
    hint: "Suivi Brief → Contrat → Tournage → Publié → Facturé HT",
    category: "projects" as const,
    icon: Sparkles,
  },
  {
    href: "/directory",
    label: "Annuaire & Coffre URSSAF",
    hint: "Influenceurs, créateurs UEFN, prestataires & Media Kits",
    category: "projects" as const,
    icon: Users,
  },
  {
    href: "/budget",
    label: "Budget",
    hint: "Tableur budget, marges, devis & factures",
    category: "budget" as const,
    icon: FileSpreadsheet,
  },
  {
    href: "/drive",
    label: "Fichiers Drive",
    hint: "Dossiers internes & espace client",
    category: "drive" as const,
    icon: FolderGit2,
  },
  {
    href: "/meetings",
    label: "Comptes rendus Krisp",
    hint: "Dossier Drive « Comptes rendus » & actions",
    category: "drive" as const,
    icon: Mic,
  },
  {
    href: "/calendar",
    label: "Agenda & Rappels",
    hint: "Jalons multi-projets & échéances",
    category: "tasks" as const,
    icon: Calendar,
  },
  {
    href: "/weeklys",
    label: "Weeklys Clients",
    hint: "Slides & brouillon Gmail",
    category: "workspace" as const,
    icon: Presentation,
  },
  {
    href: "/reporting",
    label: "Reporting Bilan",
    hint: "Fortnite, Influence, Excel & Slides",
    category: "workspace" as const,
    icon: BarChart3,
  },
  {
    href: "/team",
    label: "Équipe & Administration",
    hint: "Annuaire, charge équipe, URSSAF, backups & audit",
    category: "projects" as const,
    icon: Users,
  },
  {
    href: "/profile",
    label: "Mon profil & Avatar",
    hint: "Personnaliser avatar & session utilisateur",
    category: "projects" as const,
    icon: UserCircle2,
  },
  {
    href: "/settings",
    label: "Paramètres",
    hint: "Google Workspace, IA, Krisp & Pennylane",
    category: "workspace" as const,
    icon: Settings,
  },
];

interface WorkspaceQuickItem {
  id: string;
  label: string;
  hint: string;
  externalUrl?: string;
  href?: string;
  openPanel?: boolean;
  locked?: boolean;
  icon: typeof FolderGit2;
}

export function CommandPalette({
  open,
  onClose,
  projects,
  activeProjectId,
  onSelectProject,
  theme,
  onToggleTheme,
}: CommandPaletteProps) {
  const router = useRouter();
  const { status, setWorkspaceOpen, setActiveWorkspaceTab } = useShell();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterCategory>("all");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const q = query.trim().toLowerCase();
  const activeProject = status?.activeProject ?? null;

  const workspaceQuickItems = useMemo<WorkspaceQuickItem[]>(() => {
    const items: WorkspaceQuickItem[] = [
      {
        id: "open-workspace-panel",
        label: "Ouvrir le panneau Google Workspace",
        hint: activeProject
          ? `${activeProject.client} · Drive, Gmail & Agenda`
          : "Aperçu contextuel Workspace",
        openPanel: true,
        icon: PanelRightOpen,
      },
    ];

    if (activeProject) {
      items.push(
        {
          id: "ws-drive-root",
          label: "Drive racine [INT]",
          hint: activeProject.driveInternalRootId
            ? `${activeProject.codeProjet} · Ouvrir dans Google Drive`
            : "Ouvrir l'explorateur Drive",
          externalUrl: activeProject.driveInternalRootId
            ? `https://drive.google.com/drive/folders/${activeProject.driveInternalRootId}`
            : undefined,
          href: activeProject.driveInternalRootId ? undefined : "/drive",
          icon: FolderGit2,
        },
        {
          id: "ws-budget-sheet",
          label: "Sheet Budget 01.1",
          hint: activeProject.budgetSheetId
            ? "Tableur Google Sheets · 100 % HT"
            : "Ouvrir le module Budget",
          externalUrl: activeProject.budgetSheetId
            ? `https://docs.google.com/spreadsheets/d/${activeProject.budgetSheetId}/edit`
            : undefined,
          href: activeProject.budgetSheetId ? undefined : "/budget",
          icon: FileSpreadsheet,
        },
        {
          id: "ws-retro-sheet",
          label: "Rétroplanning 02.1",
          hint: "VERROU 02.1 · Jamais synchro [EXT]",
          externalUrl: activeProject.retroplanningSheetId
            ? `https://docs.google.com/spreadsheets/d/${activeProject.retroplanningSheetId}/edit`
            : undefined,
          href: activeProject.retroplanningSheetId
            ? undefined
            : "/retroplanning",
          locked: true,
          icon: GanttChartSquare,
        },
        {
          id: "ws-gmail-drafts",
          label: "Gmail #drafts",
          hint: "Draft-First · Zéro envoi automatique",
          externalUrl: "https://mail.google.com/mail/u/0/#drafts",
          icon: Mail,
        }
      );
    }

    return items;
  }, [activeProject]);

  const matchedActions = useMemo(() => {
    if (filter !== "all" && filter !== "tasks" && filter !== "budget" && filter !== "drive" && filter !== "workspace") {
      return [];
    }
    return QUICK_ACTIONS.filter((item) => {
      if (filter !== "all" && item.category !== filter) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q)
      );
    });
  }, [filter, q]);

  const matchedProjects = useMemo(() => {
    if (filter !== "all" && filter !== "projects") return [];
    const res = projects.filter(
      (p) =>
        !q ||
        p.client.toLowerCase().includes(q) ||
        p.nomJeu.toLowerCase().includes(q) ||
        p.codeProjet.toLowerCase().includes(q)
    );
    return q || filter === "projects" ? res : res.slice(0, 5);
  }, [filter, projects, q]);

  const matchedNav = useMemo(() => {
    if (filter !== "all" && filter !== "projects" && filter !== "tasks" && filter !== "budget" && filter !== "drive" && filter !== "workspace") {
      return [];
    }
    return NAV_COMMANDS.filter((item) => {
      if (filter !== "all" && item.category !== filter) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q)
      );
    });
  }, [filter, q]);

  const matchedWorkspace = useMemo(() => {
    if (filter !== "all" && filter !== "workspace" && filter !== "drive") {
      return [];
    }
    return workspaceQuickItems.filter((item) => {
      if (filter === "drive" && item.id !== "ws-drive-root") return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q)
      );
    });
  }, [filter, q, workspaceQuickItems]);

  const showThemeCommand =
    filter === "all" &&
    (!q ||
      "theme".includes(q) ||
      "thème".includes(q) ||
      "sombre".includes(q) ||
      "clair".includes(q) ||
      "dark".includes(q) ||
      "mode".includes(q));

  const flatItems = useMemo(() => {
    const list: Array<
      | { kind: "action"; href: string }
      | { kind: "project"; id: string }
      | { kind: "nav"; href: string }
      | { kind: "workspace"; item: WorkspaceQuickItem }
      | { kind: "theme" }
    > = [];
    for (const a of matchedActions) {
      list.push({ kind: "action", href: a.href });
    }
    for (const p of matchedProjects) {
      list.push({ kind: "project", id: p.id });
    }
    for (const item of matchedNav) {
      list.push({ kind: "nav", href: item.href });
    }
    for (const ws of matchedWorkspace) {
      list.push({ kind: "workspace", item: ws });
    }
    if (showThemeCommand) {
      list.push({ kind: "theme" });
    }
    return list;
  }, [
    matchedActions,
    matchedProjects,
    matchedNav,
    matchedWorkspace,
    showThemeCommand,
  ]);

  const safeIndex =
    flatItems.length === 0 ? 0 : Math.min(selectedIndex, flatItems.length - 1);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      setQuery("");
      setFilter("all");
      setSelectedIndex(0);
      inputRef.current?.focus();
    }, 10);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[safeIndex]?.scrollIntoView({ block: "nearest" });
  }, [open, safeIndex]);

  function executeWorkspaceItem(item: WorkspaceQuickItem) {
    if (item.openPanel) {
      setActiveWorkspaceTab("overview");
      setWorkspaceOpen(true);
      onClose();
      return;
    }
    if (item.externalUrl) {
      window.open(item.externalUrl, "_blank", "noopener,noreferrer");
      onClose();
      return;
    }
    if (item.href) {
      router.push(item.href);
      onClose();
    }
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) =>
          flatItems.length === 0 ? 0 : (i + 1) % flatItems.length
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) =>
          flatItems.length === 0
            ? 0
            : (i - 1 + flatItems.length) % flatItems.length
        );
      } else if (e.key === "Enter" && flatItems.length > 0) {
        e.preventDefault();
        const chosen = flatItems[Math.min(selectedIndex, flatItems.length - 1)];
        if (!chosen) return;
        if (chosen.kind === "project") {
          void onSelectProject(chosen.id);
          onClose();
        } else if (chosen.kind === "theme") {
          onToggleTheme(theme === "dark" ? "light" : "dark");
          onClose();
        } else if (chosen.kind === "workspace") {
          executeWorkspaceItem(chosen.item);
        } else {
          router.push(chosen.href);
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    onClose,
    flatItems,
    selectedIndex,
    onSelectProject,
    onToggleTheme,
    theme,
    router,
  ]);

  const workspaceBaseIdx =
    matchedActions.length + matchedProjects.length + matchedNav.length;
  const themeFlatIdx = workspaceBaseIdx + matchedWorkspace.length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel="Recherche rapide"
      maxWidthClass="max-w-xl"
    >
      <div className="flex flex-col overflow-hidden">
        {/* Omnibox Search Header */}
        <div className="flex items-center gap-3 border-b border-[var(--go-border)] px-4 py-3">
          <Search
            className="h-4 w-4 shrink-0 text-[var(--go-muted)]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Aller à une page, changer de projet, ouvrir Drive…"
            className="flex-1 bg-transparent text-sm text-[var(--go-text)] placeholder:text-[var(--go-muted)] focus:outline-none"
          />
          <IconButton
            aria-label="Fermer la recherche"
            icon={<X className="h-4 w-4" />}
            size="sm"
            onClick={onClose}
          />
        </div>

        {/* Filter Chips (role=tab so getByRole("button") targets navigation actions directly) */}
        <div
          role="tablist"
          aria-label="Filtrer les résultats"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-[var(--go-border)] bg-[var(--go-surface)] px-4 py-2"
        >
          {FILTER_CHIPS.map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setFilter(chip.id);
                  setSelectedIndex(0);
                }}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                    : "bg-[var(--go-surface-subtle)] text-[var(--go-text-secondary)] hover:text-[var(--go-text)]"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <div className="max-h-96 space-y-4 overflow-y-auto p-3">
          {flatItems.length === 0 && (
            <div className="px-4 py-8 text-center">
              <p className="text-xs font-semibold text-[var(--go-text)]">
                Aucun résultat pour « {query} »
              </p>
              <p className="mt-1 text-[11px] text-[var(--go-muted)]">
                Essayez un nom de client, un code projet ou une page (budget,
                tâches, drive…).
              </p>
            </div>
          )}

          {matchedActions.length > 0 && (
            <div>
              <p className="mb-1.5 px-2 text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                Actions rapides
              </p>
              <div className="space-y-0.5">
                {matchedActions.map((act, idx) => {
                  const Icon = act.icon;
                  const isSelected = safeIndex === idx;
                  return (
                    <button
                      key={act.label}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        router.push(act.href);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-[background-color,transform] duration-100 ease-out-quint active:scale-[0.99] ${
                        isSelected
                          ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                          : "hover:bg-[var(--go-surface-subtle)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isSelected
                              ? "text-[var(--go-primary-on-container)]"
                              : "text-[var(--go-primary)]"
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate font-semibold text-[var(--go-text)]">
                          {act.label}
                        </span>
                      </span>
                      <span className="hidden shrink-0 text-[11px] text-[var(--go-muted)] sm:inline">
                        {act.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedProjects.length > 0 && (
            <div>
              <p className="mb-1.5 px-2 text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                Projets
              </p>
              <div className="space-y-0.5">
                {matchedProjects.map((p, idx) => {
                  const isCurrent = p.id === activeProjectId;
                  const flatIdx = matchedActions.length + idx;
                  const isSelected = safeIndex === flatIdx;
                  return (
                    <button
                      key={p.id}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(flatIdx)}
                      onClick={() => {
                        void onSelectProject(p.id);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-[background-color,transform] duration-100 ease-out-quint active:scale-[0.99] ${
                        isSelected
                          ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                          : "hover:bg-[var(--go-surface-subtle)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-[var(--go-primary)]"
                          aria-hidden="true"
                        />
                        <span className="truncate font-semibold text-[var(--go-text)]">
                          {p.client} — {p.nomJeu}
                        </span>
                        <span className="go-tabular shrink-0 font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                          {p.codeProjet}
                        </span>
                      </span>
                      {isCurrent && <Badge tone="success">Actif</Badge>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedNav.length > 0 && (
            <div>
              <p className="mb-1.5 px-2 text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                Pages
              </p>
              <div className="space-y-0.5">
                {matchedNav.map((item, idx) => {
                  const Icon = item.icon;
                  const flatIdx =
                    matchedActions.length + matchedProjects.length + idx;
                  const isSelected = safeIndex === flatIdx;
                  return (
                    <button
                      key={item.href}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(flatIdx)}
                      onClick={() => {
                        router.push(item.href);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                          : "hover:bg-[var(--go-surface-subtle)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className="h-4 w-4 shrink-0 text-[var(--go-primary)]"
                          aria-hidden="true"
                        />
                        <span className="truncate font-semibold text-[var(--go-text)]">
                          {item.label}
                        </span>
                      </span>
                      <span className="hidden shrink-0 text-[11px] text-[var(--go-muted)] sm:inline">
                        {item.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedWorkspace.length > 0 && (
            <div>
              <p className="mb-1.5 px-2 text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                Google Workspace
              </p>
              <div className="space-y-0.5">
                {matchedWorkspace.map((ws, idx) => {
                  const Icon = ws.icon;
                  const flatIdx = workspaceBaseIdx + idx;
                  const isSelected = safeIndex === flatIdx;
                  return (
                    <button
                      key={ws.id}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(flatIdx)}
                      onClick={() => executeWorkspaceItem(ws)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                          : "hover:bg-[var(--go-surface-subtle)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className="h-4 w-4 shrink-0 text-[var(--go-primary)]"
                          aria-hidden="true"
                        />
                        <span className="truncate font-semibold text-[var(--go-text)]">
                          {ws.label}
                        </span>
                        {ws.locked && (
                          <Lock
                            className="h-3 w-3 shrink-0 text-[var(--go-muted)]"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--go-muted)]">
                        <span className="hidden sm:inline">{ws.hint}</span>
                        {ws.externalUrl && (
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {showThemeCommand && (
            <div>
              <p className="mb-1.5 px-2 text-[11px] font-bold tracking-wider text-[var(--go-muted)] uppercase">
                Préférence
              </p>
              <button
                ref={(el) => {
                  itemRefs.current[themeFlatIdx] = el;
                }}
                type="button"
                onMouseEnter={() => setSelectedIndex(themeFlatIdx)}
                onClick={() => {
                  onToggleTheme(theme === "dark" ? "light" : "dark");
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                  safeIndex === themeFlatIdx
                    ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                    : "hover:bg-[var(--go-surface-subtle)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {theme === "dark" ? (
                    <Sun className="h-4 w-4 text-[var(--go-primary)]" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4 w-4 text-[var(--go-primary)]" aria-hidden="true" />
                  )}
                  <span className="font-semibold text-[var(--go-text)]">
                    Passer en mode {theme === "dark" ? "clair" : "sombre"}
                  </span>
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--go-border)] bg-[var(--go-surface)] px-4 py-2 text-[11px] text-[var(--go-muted)]">
          <span>↑↓ naviguer · ↵ ouvrir · Échap fermer</span>
          <span className="font-mono">GO L&apos;Intrus</span>
        </div>
      </div>
    </Modal>
  );
}
