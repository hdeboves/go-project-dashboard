"use client";

import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  ArrowUpDown,
  Building2,
  CalendarClock,
  Check,
  ExternalLink,
  FolderKanban,
  FolderOpen,
  LayoutGrid,
  ListChecks,
  PackageCheck,
  Plus,
  Search,
  Share2,
  Sparkles,
  Table2,
  Target,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AvatarDisplay } from "@/components/AvatarDisplay";
import { ProjectShareModal } from "@/components/ProjectShareModal";
import { useShell } from "@/components/ShellContext";
import {
  Badge,
  type BadgeTone,
  Button,
  Card,
  EmptyState,
  IconButton,
  Input,
  Select,
  SkeletonCard,
} from "@/components/ui";
import { toCents } from "@/lib/budget/calculator";
import { fetchWithDedup, getTabCache } from "@/lib/client/tab-cache";
import type { ProjectBannerTheme } from "@/lib/projects/fiche";
import { getParisTodayIso } from "@/lib/shared/dates";
import {
  PROJECT_CATEGORIES,
  PROJECT_CATEGORY_META,
  RETRO_PHASE_STAGES,
  type ProjectCategory,
} from "@/lib/templates/project-templates";
import { showToast } from "@/lib/toast";

interface PortfolioMemberUser {
  id: string;
  email: string;
  name: string;
  avatarId: string;
  avatarBg: string;
}

interface PortfolioFicheSummary {
  bannerTheme: ProjectBannerTheme;
  clients: Array<{
    id: string;
    name: string;
    role: string;
  }>;
  startDate: string;
  endDate: string;
  brief: string;
  kpisTotal: number;
  kpisAchieved: number;
  kpiPreview: string;
  deliverablesTotal: number;
  deliverablesValidated: number;
  risks: string;
  opportunities: string;
  stickyNotesCount: number;
}

interface PortfolioProjectItem {
  id: string;
  codeProjet: string;
  client: string;
  nomJeu: string;
  category?: ProjectCategory;
  owner?: PortfolioMemberUser | null;
  members?: Array<{
    id: string;
    userId: string;
    role: string;
    user: PortfolioMemberUser;
  }>;
  accessRole?: string;
  isArchived?: boolean;
  archivedAt?: string | null;
  isSandbox: boolean;
  driveInternalRootId: string | null;
  driveExternalRootId: string | null;
  budgetSheetId: string | null;
  retroplanningSheetId: string | null;
  talentsJson: string;
  driftCount: number;
  cpConflictCount: number;
  pendingInvoicesCount: number;
  health: "SAIN" | "VIGILANCE" | "CRITIQUE";
  healthReasons?: string[];
  ficheSummary?: PortfolioFicheSummary;
  budget: {
    totalSoldHt: number;
    totalPreOpHt: number;
    totalActualHt: number;
    consumedPct: number;
    marginHt: number;
    marginPct: number;
    forecastCostHt?: number;
    forecastMarginHt?: number;
    forecastMarginPct?: number;
    budgetAlertCount: number;
  };
  tasks: {
    total: number;
    done: number;
    late: number;
    progressPct: number;
    nextMilestone: {
      title: string;
      date: string;
      isMilestone: boolean;
    } | null;
  };
  lastMeeting: {
    id: string;
    title: string;
    meetingDate: string;
  } | null;
  _count: {
    driveNodes: number;
    invoices: number;
    retroTasks: number;
    meetingNotes: number;
  };
}

interface PortfolioSummary {
  totalProjects: number;
  archivedCount?: number;
  healthyCount: number;
  watchCount: number;
  criticalCount: number;
  totalSoldHt: number;
  totalActualHt: number;
  globalMarginPct: number;
  globalForecastMarginPct?: number;
  avgProgressPct: number;
  totalPendingInvoices: number;
  totalLateTasks: number;
  totalMeetings: number;
}

const BANNER_ACCENT_BAR: Record<ProjectBannerTheme, string> = {
  indigo: "from-indigo-600 to-violet-600",
  sky: "from-sky-600 to-cyan-500",
  emerald: "from-emerald-600 to-teal-500",
  violet: "from-violet-600 to-purple-600",
  amber: "from-amber-500 to-orange-500",
  slate: "from-zinc-700 to-zinc-600",
};

function formatEur(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const formatted = rounded
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  return `${formatted}\u00A0€`;
}

function formatIsoFrenchDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "À définir";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}

function computeEndDateBadge(
  endIso: string | null | undefined,
  todayIso: string,
  allTasksDone: boolean
): {
  dateLabel: string;
  countdown: string;
  tone: BadgeTone;
} {
  if (!endIso || !/^\d{4}-\d{2}-\d{2}/.test(endIso)) {
    return { dateLabel: "À définir", countdown: "", tone: "neutral" };
  }
  const [ey, em, ed] = endIso.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = todayIso.slice(0, 10).split("-").map(Number);
  const diffDays = Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / 86_400_000
  );
  const dateLabel = formatIsoFrenchDate(endIso);
  if (allTasksDone && diffDays <= 0) {
    return { dateLabel, countdown: "Clôturé", tone: "success" };
  }
  if (diffDays < 0) {
    return {
      dateLabel,
      countdown: `+${Math.abs(diffDays)} j retard`,
      tone: "danger",
    };
  }
  if (diffDays === 0) {
    return { dateLabel, countdown: "Aujourd'hui", tone: "warning" };
  }
  if (diffDays <= 7) {
    return { dateLabel, countdown: `J-${diffDays}`, tone: "warning" };
  }
  return { dateLabel, countdown: `J-${diffDays}`, tone: "primary" };
}

function firstNameOf(name: string | null | undefined, email?: string): string {
  const clean = (name ?? "").trim();
  if (clean) {
    const first = clean.split(/\s+/)[0] ?? clean;
    return first.charAt(0).toUpperCase() + first.slice(1);
  }
  const local = (email ?? "").split("@")[0]?.split(/[._-]+/)[0] ?? "";
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : "Membre";
}

function collectProjectPeople(p: PortfolioProjectItem): PortfolioMemberUser[] {
  const seen = new Set<string>();
  const list: PortfolioMemberUser[] = [];
  if (p.owner && !seen.has(p.owner.id)) {
    seen.add(p.owner.id);
    list.push(p.owner);
  }
  for (const m of p.members ?? []) {
    if (m.user && !seen.has(m.user.id)) {
      seen.add(m.user.id);
      list.push(m.user);
    }
  }
  return list;
}

/**
 * R4 4-state budget coloring:
 * - < 90%: neutral/emerald healthy
 * - 90% <= pct < 100%: amber vigilance
 * - === 100% exact (in cents): emerald "Soldé 100 %" without alert
 * - > 100%: rose overrun alert
 */
function getBudgetConsumptionState(
  totalActualHt: number,
  totalPreOpHt: number,
  consumedPct: number
): {
  tone: BadgeTone;
  textClass: string;
  label: string;
  isSettled: boolean;
} {
  const actualCents = toCents(totalActualHt);
  const preOpCents = toCents(totalPreOpHt);

  if ((preOpCents === 0 && actualCents > 0) || actualCents > preOpCents) {
    const displayPct =
      preOpCents > 0
        ? Math.max(101, Math.round((actualCents / preOpCents) * 100))
        : Math.max(101, Math.round(consumedPct));
    return {
      tone: "danger",
      textClass: "text-[var(--go-danger)]",
      label: `Dépassement (${displayPct}%)`,
      isSettled: false,
    };
  }
  if (preOpCents > 0 && actualCents === preOpCents) {
    return {
      tone: "success",
      textClass: "text-[var(--go-success)]",
      label: "Soldé 100 %",
      isSettled: true,
    };
  }
  if (preOpCents > 0 && actualCents * 10 >= preOpCents * 9) {
    const displayPct = Math.min(
      99,
      Math.max(90, Math.round((actualCents / preOpCents) * 100))
    );
    return {
      tone: "warning",
      textClass: "text-[var(--go-warning)]",
      label: `Vigilance ${displayPct}%`,
      isSettled: false,
    };
  }
  const displayPct =
    preOpCents > 0
      ? Math.min(89, Math.round((actualCents / preOpCents) * 100))
      : 0;
  return {
    tone: "neutral",
    textClass: "text-[var(--go-muted)]",
    label: `${displayPct}%`,
    isSettled: false,
  };
}

function NewProjectQueryWatcher({
  onOpenNew,
}: {
  onOpenNew: () => void;
}) {
  const searchParams = useSearchParams();
  const isNewParam = searchParams.get("new") === "1";
  const prevTriggeredRef = useRef(false);

  useEffect(() => {
    if (isNewParam && !prevTriggeredRef.current) {
      prevTriggeredRef.current = true;
      onOpenNew();
    } else if (!isNewParam) {
      prevTriggeredRef.current = false;
    }
  }, [isNewParam, onOpenNew]);

  return null;
}

export default function ProjectsPage() {
  const router = useRouter();
  const { status: shellStatus, refreshShell, selectProject } = useShell();
  const sandboxMode = Boolean(shellStatus?.sandboxMode);
  const activeProjectId = shellStatus?.activeProjectId ?? null;
  const todayIso = getParisTodayIso();

  const [projects, setProjects] = useState<PortfolioProjectItem[]>([]);
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [sortBy, setSortBy] = useState<"endDate" | "name" | "progress" | "sold">(
    "endDate"
  );
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [archiveTab, setArchiveTab] = useState<"active" | "archived">("active");
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminScopeAll, setAdminScopeAll] = useState(false);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Create project form state
  const [codeProjet, setCodeProjet] = useState("");
  const [client, setClient] = useState("");
  const [nomJeu, setNomJeu] = useState("");
  const [category, setCategory] = useState<ProjectCategory>("JEU");
  const [seedBlankTemplates, setSeedBlankTemplates] = useState(true);
  const [cloneFromProjectId, setCloneFromProjectId] = useState("");
  const [kickoffDate, setKickoffDate] = useState("");
  const [launchDate, setLaunchDate] = useState("");
  const [provisionDrive, setProvisionDrive] = useState(false);
  const [startPhaseValue, setStartPhaseValue] = useState<string>("0");

  // Team collaborators picker for new project creation
  const [teamUsers, setTeamUsers] = useState<PortfolioMemberUser[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<
    Array<{ userId: string; role: "EDITOR" | "VIEWER" }>
  >([]);
  const [invitedEmailInput, setInvitedEmailInput] = useState("");
  const [invitedEmails, setInvitedEmails] = useState<string[]>([]);

  const [shareTarget, setShareTarget] = useState<{
    id: string;
    label: string;
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const openNewDrawerFromQuery = useCallback(() => {
    setProvisionDrive(Boolean(shellStatus?.googleConnected));
    setCreateOpen(true);
  }, [shellStatus?.googleConnected]);

  const loadProjects = useCallback(
    async (forceRefresh = false) => {
      const cacheKey = adminScopeAll ? "projects:all" : "projects:mine";
      type ProjectsBundle = {
        projPayload: {
          projects: PortfolioProjectItem[];
          portfolioSummary?: PortfolioSummary;
          isAdmin?: boolean;
        };
        users: PortfolioMemberUser[];
      };

      const cached = !forceRefresh
        ? getTabCache<ProjectsBundle>(cacheKey)
        : null;
      if (cached) {
        setProjects(cached.projPayload.projects);
        setSummary(cached.projPayload.portfolioSummary ?? null);
        setIsAdmin(Boolean(cached.projPayload.isAdmin));
        setTeamUsers(cached.users);
        setLoading(false);
      } else {
        setLoading(true);
      }

      try {
        const projectsUrl = adminScopeAll
          ? "/api/projects?scope=all"
          : "/api/projects";
        const fresh = await fetchWithDedup<ProjectsBundle>(
          cacheKey,
          async () => {
            const [projRes, usersRes] = await Promise.all([
              fetch(projectsUrl, { cache: "no-store" }),
              fetch("/api/users", { cache: "no-store" }),
            ]);
            if (!projRes.ok) return null;
            const projPayload = (await projRes.json()) as ProjectsBundle["projPayload"];
            const usersJson = usersRes.ok
              ? ((await usersRes.json()) as { users?: PortfolioMemberUser[] })
              : { users: [] };
            return { projPayload, users: usersJson.users ?? [] };
          },
          { force: forceRefresh }
        );

        if (fresh) {
          setProjects(fresh.projPayload.projects);
          setSummary(fresh.projPayload.portfolioSummary ?? null);
          setIsAdmin(Boolean(fresh.projPayload.isAdmin));
          setTeamUsers(fresh.users);
        }
      } finally {
        setLoading(false);
      }
    },
    [adminScopeAll]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadProjects();
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadProjects]);

  async function handleOpenProject(projectId: string, destination = "/") {
    setOpeningId(projectId);
    try {
      await selectProject(projectId);
      router.push(destination);
    } finally {
      setOpeningId(null);
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      const skipRetroTasks = startPhaseValue === "EMPTY";
      const parsedStartPhase = skipRetroTasks
        ? 0
        : Math.max(0, Number.parseInt(startPhaseValue, 10) || 0);
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codeProjet,
          client,
          nomJeu,
          category,
          seedBlankTemplates,
          startPhaseIndex: parsedStartPhase,
          priorPhasesMode: "MARK_DONE",
          skipRetroTasks,
          cloneFromProjectId: cloneFromProjectId || undefined,
          kickoffDate: kickoffDate || undefined,
          launchDate: launchDate || undefined,
          members: selectedMembers.length > 0 ? selectedMembers : undefined,
          memberEmails: invitedEmails.length > 0 ? invitedEmails : undefined,
          isSandbox: sandboxMode,
          provisionDrive,
          activateProject: true,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        project?: { id: string };
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Impossible de créer le projet.",
        });
      } else {
        const collabCount = selectedMembers.length + invitedEmails.length;
        const collabSuffix =
          collabCount > 0
            ? ` avec ${collabCount} collaborateur${collabCount > 1 ? "s" : ""}`
            : "";
        const msg = `Projet « ${nomJeu} » (CP ${codeProjet}) créé${collabSuffix} et activé.`;
        setFeedback({ type: "success", text: msg });
        showToast(msg);
        setCodeProjet("");
        setClient("");
        setNomJeu("");
        setSelectedMembers([]);
        setInvitedEmails([]);
        setInvitedEmailInput("");
        setCreateOpen(false);
        await loadProjects(true);
        await refreshShell();
        window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleArchive(
    p: PortfolioProjectItem,
    nextArchived: boolean
  ) {
    setArchivingId(p.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${p.id}/archive`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: nextArchived }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Impossible de modifier l'état d'archive.",
        });
      } else {
        const msg = nextArchived
          ? `Projet « ${p.nomJeu} » archivé.`
          : `Projet « ${p.nomJeu} » restauré.`;
        setFeedback({ type: "success", text: msg });
        showToast(msg, "success", {
          action: {
            label: "Annuler",
            onClick: () => {
              void handleToggleArchive(p, !nextArchived);
            },
          },
        });
        await loadProjects(true);
        await refreshShell();
        window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      }
    } finally {
      setArchivingId(null);
    }
  }

  const activeProjects = useMemo(
    () => projects.filter((p) => !p.isArchived),
    [projects]
  );
  const archivedProjects = useMemo(
    () => projects.filter((p) => Boolean(p.isArchived)),
    [projects]
  );

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const pool = archiveTab === "archived" ? archivedProjects : activeProjects;
    const matched = pool.filter((p) => {
      if (q) {
        const clientsJoined = (p.ficheSummary?.clients ?? [])
          .map((c) => c.name.toLowerCase())
          .join(" ");
        const peopleJoined = collectProjectPeople(p)
          .map((u) => u.name.toLowerCase())
          .join(" ");
        const haystack =
          `${p.nomJeu} ${p.client} ${p.codeProjet} ${clientsJoined} ${peopleJoined}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      if (sortBy === "name") {
        return a.nomJeu.localeCompare(b.nomJeu, "fr") * mult;
      }
      if (sortBy === "endDate") {
        const da = a.ficheSummary?.endDate || "9999-12-31";
        const db = b.ficheSummary?.endDate || "9999-12-31";
        return da.localeCompare(db) * mult;
      }
      if (sortBy === "progress") {
        return (a.tasks.progressPct - b.tasks.progressPct) * mult;
      }
      return (a.budget.totalSoldHt - b.budget.totalSoldHt) * mult;
    });
  }, [
    activeProjects,
    archivedProjects,
    archiveTab,
    searchQuery,
    sortBy,
    sortDir,
  ]);

  function toggleSort(col: "name" | "endDate" | "progress" | "sold") {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "name" || col === "endDate" ? "asc" : "desc");
    }
  }

  const totalAlerts =
    (summary?.totalPendingInvoices ?? 0) + (summary?.totalLateTasks ?? 0);

  function renderCondensedFicheCard(p: PortfolioProjectItem) {
    const isActive = p.id === activeProjectId;
    const budgetState = getBudgetConsumptionState(
      p.budget.totalActualHt,
      p.budget.totalPreOpHt,
      p.budget.consumedPct
    );
    const fs = p.ficheSummary;
    const themeBar =
      BANNER_ACCENT_BAR[fs?.bannerTheme ?? "indigo"] ??
      BANNER_ACCENT_BAR.indigo;
    const endDateInfo = computeEndDateBadge(
      fs?.endDate,
      todayIso,
      p.tasks.total > 0 && p.tasks.done === p.tasks.total
    );
    const displayClients =
      fs && fs.clients.length > 0
        ? fs.clients
        : [{ id: "main", name: p.client, role: "CLIENT_FINAL" }];
    const people = collectProjectPeople(p);
    const showBudgetBadge =
      budgetState.tone === "danger" ||
      budgetState.tone === "warning" ||
      budgetState.isSettled;

    return (
      <Card
        key={p.id}
        padding="none"
        data-testid={`project-card-${p.codeProjet}`}
        className={`group flex flex-col justify-between overflow-hidden transition-all hover:border-[var(--go-primary)]/45 hover:shadow-md ${
          isActive
            ? "border-[var(--go-primary)]/50 ring-1 ring-[var(--go-primary)]/20"
            : ""
        }`}
      >
        {/* Top identity color ribbon matching the project's banner theme */}
        <div
          aria-hidden="true"
          className={`h-1.5 w-full bg-gradient-to-r ${themeBar}`}
        />

        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="space-y-3">
            {/* Row 1: Project Name (no client prefix) + Single CP + Active pill */}
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleOpenProject(p.id, "/")}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-base font-bold tracking-tight text-[var(--go-text)] transition-colors group-hover:text-[var(--go-primary)]">
                    {p.nomJeu}
                  </h3>
                  <span className="shrink-0 rounded-md bg-[var(--go-surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-muted)]">
                    CP {p.codeProjet}
                  </span>
                </div>
              </button>

              {isActive && !p.isArchived && (
                <Badge tone="primary" className="shrink-0">
                  Actif
                </Badge>
              )}
            </div>

            {/* Row 2: Client(s) & Intermédiaire */}
            <div className="flex flex-wrap items-center gap-1.5">
              {displayClients.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--go-border)] bg-[var(--go-surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--go-text-secondary)]"
                >
                  <Building2
                    className="h-3 w-3 shrink-0 text-[var(--go-muted)]"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[var(--go-text)]">
                    {c.name || "Client"}
                  </span>
                  {c.role === "AGENCE_INTERMEDIAIRE" && (
                    <span className="text-[var(--go-muted)]">
                      · Intermédiaire
                    </span>
                  )}
                </span>
              ))}
            </div>

            {/* Row 2B: Rappel clair des personnes sur le projet */}
            {people.length > 0 && (
              <div
                data-testid={`project-people-${p.codeProjet}`}
                className="flex flex-wrap items-center gap-1.5"
              >
                <Users
                  className="h-3.5 w-3.5 shrink-0 text-[var(--go-muted)]"
                  aria-hidden="true"
                />
                {people.slice(0, 4).map((person) => (
                  <span
                    key={person.id}
                    title={`${person.name} (${person.email})`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--go-border)] bg-[var(--go-surface)] py-0.5 pr-2 pl-1 text-[11px] font-medium text-[var(--go-text-secondary)]"
                  >
                    <AvatarDisplay
                      avatarId={person.avatarId}
                      avatarBg={person.avatarBg}
                      size="xs"
                    />
                    <span>{firstNameOf(person.name, person.email)}</span>
                  </span>
                ))}
                {people.length > 4 && (
                  <span className="rounded-full bg-[var(--go-surface-subtle)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-muted)]">
                    +{people.length - 4}
                  </span>
                )}
              </div>
            )}

            {/* Row 3: 3 Core Fiche Metrics (Montant vendu · Date de fin · Avancement) */}
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-2.5">
              {/* Montant vendu */}
              <div className="min-w-0">
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--go-muted)]">
                  <Wallet className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">Vendu HT</span>
                </p>
                <p className="mt-1 truncate font-mono text-xs font-bold tabular-nums text-[var(--go-text)]">
                  {p.budget.totalSoldHt > 0
                    ? formatEur(p.budget.totalSoldHt)
                    : "—"}
                </p>
                {showBudgetBadge && (
                  <p
                    className={`mt-0.5 truncate font-mono text-[11px] font-semibold tabular-nums ${budgetState.textClass}`}
                  >
                    {budgetState.label}
                  </p>
                )}
              </div>

              {/* Date de fin */}
              <div className="min-w-0 border-l border-[var(--go-border)] pl-2.5">
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--go-muted)]">
                  <CalendarClock
                    className="h-3 w-3 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">Date de fin</span>
                </p>
                <p className="mt-1 truncate font-mono text-xs font-bold tabular-nums text-[var(--go-text)]">
                  {endDateInfo.dateLabel}
                </p>
                {endDateInfo.countdown && (
                  <p
                    className={`mt-0.5 truncate font-mono text-[11px] font-semibold tabular-nums ${
                      endDateInfo.tone === "danger"
                        ? "text-[var(--go-danger)]"
                        : endDateInfo.tone === "warning"
                          ? "text-[var(--go-warning)]"
                          : endDateInfo.tone === "success"
                            ? "text-[var(--go-success)]"
                            : "text-[var(--go-primary)]"
                    }`}
                  >
                    {endDateInfo.countdown}
                  </p>
                )}
              </div>

              {/* Avancement */}
              <div className="min-w-0 border-l border-[var(--go-border)] pl-2.5">
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--go-muted)]">
                  <ListChecks className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">Avancement</span>
                </p>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="font-mono text-xs font-bold tabular-nums text-[var(--go-text)]">
                    {p.tasks.progressPct}%
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                    ({p.tasks.done}/{p.tasks.total})
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--go-border-strong)]">
                  <div
                    className="h-full rounded-full bg-[var(--go-primary)]"
                    style={{ width: `${p.tasks.progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Row 4: Condensed Brief (KPIs + Livrables + Brief snippet) */}
            {(fs?.brief ||
              (fs?.kpiPreview ?? "").length > 0 ||
              (fs?.deliverablesTotal ?? 0) > 0) && (
              <div className="space-y-1.5 text-xs">
                {fs?.brief && (
                  <p className="line-clamp-2 text-xs leading-relaxed text-[var(--go-text-secondary)]">
                    {fs.brief}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {(fs?.deliverablesTotal ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--go-success-container)] px-2 py-0.5 font-mono font-semibold tabular-nums text-[#047857] dark:text-emerald-300">
                      <PackageCheck className="h-3 w-3" aria-hidden="true" />
                      {fs?.deliverablesValidated}/{fs?.deliverablesTotal}{" "}
                      livrables
                    </span>
                  )}
                  {fs?.kpiPreview && (
                    <span className="inline-flex max-w-full items-center gap-1 truncate rounded-md bg-[var(--go-primary-container)] px-2 py-0.5 font-medium text-[var(--go-primary-on-container)]">
                      <Target className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{fs.kpiPreview}</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Row 5: Risques identifiés (directement visible si renseigné) */}
            {fs?.risks && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-[var(--go-warning-container)]/60 px-2.5 py-2 text-[11px] text-[#92400E] dark:text-amber-200">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span className="line-clamp-2 font-medium">{fs.risks}</span>
              </div>
            )}

            {/* Row 6: Compact urgent badges (only if any) */}
            {(p.pendingInvoicesCount > 0 || p.tasks.late > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {p.pendingInvoicesCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleOpenProject(p.id, "/budget?tab=invoices")
                    }
                    className="rounded-full border border-amber-600/25 bg-[var(--go-warning-container)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#92400E] hover:brightness-95 dark:text-amber-300"
                  >
                    {p.pendingInvoicesCount} fact. à valider
                  </button>
                )}
                {p.tasks.late > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleOpenProject(p.id, "/retroplanning?filter=late")
                    }
                    className="rounded-full border border-rose-600/25 bg-[var(--go-danger-container)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--go-danger-on-container)] hover:brightness-95"
                  >
                    {p.tasks.late} retard{p.tasks.late > 1 ? "s" : ""}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Clean Footer: Drive button, Share, Archive + Primary Open CTA */}
          <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--go-border)] pt-3">
            <div className="flex items-center gap-1.5">
              {p.driveInternalRootId ? (
                <a
                  href={`https://drive.google.com/drive/folders/${p.driveInternalRootId}`}
                  target="_blank"
                  rel="noreferrer"
                  data-testid={`project-drive-btn-${p.codeProjet}`}
                  title="Ouvrir le dossier Google Drive du projet"
                  className="go-tactile inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 text-xs font-semibold text-[var(--go-text)] hover:border-[var(--go-primary)]/50 hover:text-[var(--go-primary)]"
                >
                  <FolderOpen
                    className="h-3.5 w-3.5 text-[var(--go-primary)]"
                    aria-hidden="true"
                  />
                  Drive
                  <ExternalLink
                    className="h-3 w-3 opacity-60"
                    aria-hidden="true"
                  />
                </a>
              ) : (
                <button
                  type="button"
                  data-testid={`project-drive-btn-${p.codeProjet}`}
                  title="Configurer le dossier Drive du projet"
                  onClick={() => void handleOpenProject(p.id, "/drive")}
                  className="go-tactile inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 text-xs font-semibold text-[var(--go-muted)] hover:border-[var(--go-primary)]/50 hover:text-[var(--go-primary)]"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Drive
                </button>
              )}

              <IconButton
                variant="secondary"
                size="sm"
                aria-label={`Partager ${p.nomJeu}`}
                title="Partager ce projet"
                onClick={() =>
                  setShareTarget({
                    id: p.id,
                    label: `${p.nomJeu} (CP ${p.codeProjet})`,
                  })
                }
                icon={<Share2 className="h-3.5 w-3.5" />}
              />
              {p.accessRole !== "VIEWER" && (
                <IconButton
                  variant="secondary"
                  size="sm"
                  disabled={archivingId === p.id}
                  aria-label={
                    p.isArchived
                      ? `Restaurer ${p.nomJeu}`
                      : `Archiver ${p.nomJeu}`
                  }
                  title={
                    p.isArchived ? "Restaurer ce projet" : "Archiver ce projet"
                  }
                  onClick={() => void handleToggleArchive(p, !p.isArchived)}
                  icon={
                    p.isArchived ? (
                      <ArchiveRestore className="h-3.5 w-3.5" />
                    ) : (
                      <Archive className="h-3.5 w-3.5" />
                    )
                  }
                />
              )}
            </div>

            <Button
              variant="primary"
              size="sm"
              loading={openingId === p.id}
              onClick={() => void handleOpenProject(p.id, "/")}
              icon={<ArrowRight className="h-3.5 w-3.5" />}
              iconPosition="right"
            >
              Ouvrir
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <Suspense fallback={null}>
        <NewProjectQueryWatcher onOpenNew={openNewDrawerFromQuery} />
      </Suspense>

      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
            Vue d&apos;ensemble · Tous les projets
          </h1>
          <p className="mt-0.5 text-xs text-[var(--go-muted)]">
            Synthèse condensée de chaque fiche projet — cliquez sur un projet
            pour l&apos;ouvrir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Button
              variant={adminScopeAll ? "tonal" : "secondary"}
              onClick={() => setAdminScopeAll((v) => !v)}
              data-testid="admin-scope-all-toggle"
              icon={<Building2 className="h-3.5 w-3.5" />}
              className="min-h-10 sm:min-h-9"
            >
              {adminScopeAll ? "Tous les projets (Admin)" : "Mes projets"}
            </Button>
          )}

          <Button
            variant="primary"
            onClick={() => {
              if (!createOpen) {
                setProvisionDrive(Boolean(shellStatus?.googleConnected));
              }
              setCreateOpen((v) => !v);
            }}
            icon={
              createOpen ? (
                <X className="h-3.5 w-3.5" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )
            }
            className="min-h-10 sm:min-h-9"
          >
            {createOpen ? "Fermer" : "Nouveau projet"}
          </Button>
        </div>
      </div>

      {/* Simplified 4-Metric Portfolio Strip (zero margin/engaged-cost clutter) */}
      <Card
        as="section"
        padding="none"
        data-testid="portfolio-summary-strip"
        className="overflow-hidden"
      >
        <div className="grid grid-cols-2 divide-y divide-[var(--go-border)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4">
            <p className="text-xs font-medium text-[var(--go-muted)]">
              Projets actifs
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--go-text)]">
              {summary?.totalProjects ?? activeProjects.length}
            </p>
            <p className="mt-1 text-[11px] text-[var(--go-muted)]">
              {archivedProjects.length > 0
                ? `${archivedProjects.length} projet(s) archivé(s)`
                : "En cours de suivi"}
            </p>
          </div>

          <div className="border-l border-[var(--go-border)] p-4 lg:border-l-0">
            <p className="text-xs font-medium text-[var(--go-muted)]">
              Montant vendu total (HT)
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--go-text)]">
              {formatEur(summary?.totalSoldHt ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--go-muted)]">
              Portefeuille projets actifs
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-medium text-[var(--go-muted)]">
              Avancement moyen
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--go-text)]">
              {summary?.avgProgressPct ?? 0}%
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--go-surface-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--go-primary)] transition-[width] duration-300"
                style={{
                  width: `${Math.min(100, summary?.avgProgressPct ?? 0)}%`,
                }}
              />
            </div>
          </div>

          <div className="border-l border-[var(--go-border)] p-4 lg:border-l-0">
            <p className="text-xs font-medium text-[var(--go-muted)]">
              Points d&apos;attention
            </p>
            <p
              className={`mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums ${
                totalAlerts > 0
                  ? "text-[var(--go-danger)]"
                  : "text-[var(--go-success)]"
              }`}
            >
              {totalAlerts}
            </p>
            <p className="mt-1 text-[11px] text-[var(--go-muted)]">
              <span className="font-mono tabular-nums">
                {summary?.totalPendingInvoices ?? 0}
              </span>{" "}
              facture(s) ·{" "}
              <span className="font-mono tabular-nums">
                {summary?.totalLateTasks ?? 0}
              </span>{" "}
              retard(s)
            </p>
          </div>
        </div>
      </Card>

      {feedback && (
        <div
          role="status"
          data-testid="projects-feedback"
          className={`rounded-2xl border px-4 py-3 text-xs ${
            feedback.type === "success"
              ? "border-emerald-600/25 bg-[var(--go-success-container)] text-[#047857] dark:text-emerald-300"
              : "border-rose-600/25 bg-[var(--go-danger-container)] text-[var(--go-danger-on-container)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* New Project Drawer */}
      {createOpen && (
        <Card as="section" padding="lg">
          <form onSubmit={handleCreateProject} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--go-text)]">
                  {provisionDrive
                    ? "Nouveau projet complet (+ Google Drive)"
                    : "Nouveau projet rapide (sans Drive)"}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--go-muted)]">
                  {provisionDrive
                    ? "Provisionne l'arborescence Drive, Google Sheets Budget & Planning et les modèles Weekly / Reporting."
                    : "Crée immédiatement la fiche projet, le budget et le planning sans toucher à Google Drive."}
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => setProvisionDrive(false)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                    !provisionDrive
                      ? "bg-[var(--go-surface)] text-[var(--go-success)] shadow-2xs ring-1 ring-[var(--go-border)]"
                      : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  Sans Drive
                </button>
                <button
                  type="button"
                  onClick={() => setProvisionDrive(true)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                    provisionDrive
                      ? "bg-[var(--go-primary-solid)] text-white shadow-2xs"
                      : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
                  }`}
                >
                  <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                  Complet (+ Drive)
                </button>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <Input
                type="text"
                required
                label="Code Projet (CP)"
                placeholder="ex : 326099"
                value={codeProjet}
                onChange={(e) => setCodeProjet(e.target.value)}
                tabular
                className="min-h-10"
              />
              <Input
                type="text"
                required
                label="Client"
                placeholder="ex : Caisse d'Épargne"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                className="min-h-10"
              />
              <Input
                type="text"
                required
                label="Nom du projet"
                placeholder="ex : Activation Fortnite"
                value={nomJeu}
                onChange={(e) => setNomJeu(e.target.value)}
                className="min-h-10"
              />
            </div>

            <div className="grid gap-3 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3.5 md:grid-cols-4">
              <Select
                label="Modèle de budget"
                value={category}
                onChange={(e) => setCategory(e.target.value as ProjectCategory)}
                className="min-h-10 text-xs"
              >
                {PROJECT_CATEGORIES.map((catId) => (
                  <option key={catId} value={catId}>
                    {PROJECT_CATEGORY_META[catId].label}
                  </option>
                ))}
              </Select>

              <Select
                label="Phase de départ"
                value={startPhaseValue}
                onChange={(e) => setStartPhaseValue(e.target.value)}
                data-testid="create-project-phase-select"
                className="min-h-10 text-xs"
              >
                {RETRO_PHASE_STAGES.map((stage, idx) => (
                  <option key={stage} value={String(idx)}>
                    {idx === 0 ? `Nouveau · ${stage}` : `En cours · ${stage}`}
                  </option>
                ))}
                <option value="EMPTY">Planning vierge (0 tâche)</option>
              </Select>

              <Input
                type="date"
                label="Date de début (optionnel)"
                value={kickoffDate}
                onChange={(e) => setKickoffDate(e.target.value)}
                tabular
                className="min-h-10 text-xs"
              />

              <Input
                type="date"
                label="Date de fin cible (optionnel)"
                value={launchDate}
                onChange={(e) => setLaunchDate(e.target.value)}
                tabular
                className="min-h-10 text-xs"
              />
            </div>

            {/* Collaborateurs sur le projet */}
            <div
              data-testid="create-project-collaborators"
              className="space-y-2.5 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--go-text)]">
                  <Users
                    className="h-3.5 w-3.5 text-[var(--go-primary)]"
                    aria-hidden="true"
                  />
                  Collaborateurs sur le projet
                </span>
                <span className="text-[11px] text-[var(--go-muted)]">
                  Cliquez sur vos collègues pour leur donner accès dès la
                  création
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {shellStatus?.currentUser && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--go-primary)]/30 bg-[var(--go-primary-container)] py-1 pr-2.5 pl-1.5 text-xs font-semibold text-[var(--go-primary-on-container)]">
                    <AvatarDisplay
                      avatarId={shellStatus.currentUser.avatarId}
                      avatarBg={shellStatus.currentUser.avatarBg}
                      size="xs"
                    />
                    <span>
                      {firstNameOf(
                        shellStatus.currentUser.name,
                        shellStatus.currentUser.email
                      )}{" "}
                      (Propriétaire)
                    </span>
                  </span>
                )}

                {teamUsers
                  .filter((u) => u.id !== shellStatus?.currentUser?.id)
                  .map((user) => {
                    const selected = selectedMembers.find(
                      (m) => m.userId === user.id
                    );
                    return (
                      <div
                        key={user.id}
                        className={`inline-flex items-center gap-1 rounded-full border py-0.5 pr-1.5 pl-1 text-xs transition-colors ${
                          selected
                            ? "border-[var(--go-primary)] bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                            : "border-[var(--go-border-strong)] bg-[var(--go-surface)] text-[var(--go-text-secondary)] hover:border-[var(--go-primary)]/50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMembers((prev) =>
                              prev.some((m) => m.userId === user.id)
                                ? prev.filter((m) => m.userId !== user.id)
                                : [...prev, { userId: user.id, role: "EDITOR" }]
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-1 py-0.5 font-medium"
                        >
                          <AvatarDisplay
                            avatarId={user.avatarId}
                            avatarBg={user.avatarBg}
                            size="xs"
                          />
                          <span>{firstNameOf(user.name, user.email)}</span>
                          {selected && <Check className="h-3 w-3" />}
                        </button>

                        {selected && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMembers((prev) =>
                                prev.map((m) =>
                                  m.userId === user.id
                                    ? {
                                        ...m,
                                        role:
                                          m.role === "EDITOR"
                                            ? "VIEWER"
                                            : "EDITOR",
                                      }
                                    : m
                                )
                              );
                            }}
                            title="Basculer entre Édition et Lecture seule"
                            className="rounded-full bg-[var(--go-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--go-text)]"
                          >
                            {selected.role === "EDITOR" ? "Édition" : "Lecture"}
                          </button>
                        )}
                      </div>
                    );
                  })}

                {invitedEmails.map((email) => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--go-primary)]/40 bg-[var(--go-primary-container)] px-2.5 py-1 text-xs font-medium text-[var(--go-primary-on-container)]"
                  >
                    <span>{email}</span>
                    <button
                      type="button"
                      aria-label={`Retirer ${email}`}
                      onClick={() =>
                        setInvitedEmails((prev) =>
                          prev.filter((e) => e !== email)
                        )
                      }
                      className="rounded-full p-0.5 hover:bg-black/10"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>

              {/* Optional invite by email */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Input
                  type="email"
                  aria-label="Ajouter un collaborateur par email"
                  value={invitedEmailInput}
                  onChange={(e) => setInvitedEmailInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const clean = invitedEmailInput.trim().toLowerCase();
                      if (
                        clean &&
                        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) &&
                        !invitedEmails.includes(clean)
                      ) {
                        setInvitedEmails((prev) => [...prev, clean]);
                        setInvitedEmailInput("");
                      }
                    }
                  }}
                  placeholder="Inviter par email (ex : prenom@gamersorigin.com)"
                  containerClassName="min-w-[220px] flex-1 sm:max-w-xs"
                  className="min-h-9 text-xs"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const clean = invitedEmailInput.trim().toLowerCase();
                    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
                      showToast("Saisissez une adresse email valide.", "error");
                      return;
                    }
                    if (!invitedEmails.includes(clean)) {
                      setInvitedEmails((prev) => [...prev, clean]);
                    }
                    setInvitedEmailInput("");
                  }}
                  icon={<Plus className="h-3.5 w-3.5" />}
                >
                  Ajouter
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--go-border)] pt-3.5">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  role="switch"
                  aria-checked={seedBlankTemplates}
                  onClick={() => setSeedBlankTemplates((v) => !v)}
                  className="inline-flex min-h-9 items-center gap-2 text-xs text-[var(--go-text)]"
                >
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      seedBlankTemplates
                        ? "bg-[var(--go-primary-solid)]"
                        : "bg-[var(--go-border-strong)]"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        seedBlankTemplates ? "translate-x-4.5" : "translate-x-1"
                      }`}
                    />
                  </span>
                  <Sparkles
                    className="h-3.5 w-3.5 text-[var(--go-primary)]"
                    aria-hidden="true"
                  />
                  <span>Modèles vierges auto</span>
                </button>

                {projects.length > 0 && (
                  <Select
                    aria-label="Cloner un projet existant"
                    value={cloneFromProjectId}
                    onChange={(e) => setCloneFromProjectId(e.target.value)}
                    containerClassName="w-56"
                    className="min-h-9 text-xs"
                  >
                    <option value="">Ne pas cloner</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        Cloner : {p.nomJeu} ({p.codeProjet})
                      </option>
                    ))}
                  </Select>
                )}
              </div>

              <Button
                type="submit"
                variant="primary"
                loading={creating}
                data-testid="create-project-btn"
                className="min-h-10 sm:min-h-9"
              >
                {creating ? "Création..." : "Créer le projet"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Single Clean Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--go-border)] bg-[var(--go-surface)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          {/* Active vs Archived */}
          <div
            role="tablist"
            aria-label="Projets actifs ou archivés"
            className="inline-flex rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={archiveTab === "active"}
              onClick={() => setArchiveTab("active")}
              data-testid="projects-tab-active"
              className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                archiveTab === "active"
                  ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-2xs"
                  : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
              }`}
            >
              Actifs ({activeProjects.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={archiveTab === "archived"}
              onClick={() => setArchiveTab("archived")}
              data-testid="projects-tab-archived"
              className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                archiveTab === "archived"
                  ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-2xs"
                  : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
              }`}
            >
              <Archive className="h-3 w-3" aria-hidden="true" />
              Archivés ({archivedProjects.length})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="text"
            aria-label="Rechercher un projet"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Projet, client ou CP..."
            leftIcon={<Search className="h-3.5 w-3.5" />}
            containerClassName="w-48 sm:w-56"
            className="min-h-9 text-xs"
          />

          <div className="inline-flex rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              aria-label="Vue cartes"
              aria-pressed={viewMode === "cards"}
              className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                viewMode === "cards"
                  ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-2xs"
                  : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Cartes</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-label="Vue tableau"
              aria-pressed={viewMode === "table"}
              className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                viewMode === "table"
                  ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-2xs"
                  : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Tableau</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content: Condensed Fiche Cards (default) OR Clean Table */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : filteredProjects.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            icon={<FolderKanban className="h-5 w-5" />}
            title="Aucun projet correspondant"
            description="Ajustez votre recherche ou créez un nouveau projet."
            action={
              searchQuery.trim().length > 0 ? (
                <Button
                  variant="secondary"
                  onClick={() => setSearchQuery("")}
                >
                  Réinitialiser la recherche
                </Button>
              ) : undefined
            }
            className="border-0 bg-transparent"
          />
        </Card>
      ) : viewMode === "cards" ? (
        <div
          data-testid="projects-condensed-grid"
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {filteredProjects.map((p) => renderCondensedFicheCard(p))}
        </div>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--go-border)] bg-[var(--go-surface-subtle)] text-[11px] font-semibold text-[var(--go-muted)]">
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("name")}
                      className="inline-flex items-center gap-1 hover:text-[var(--go-text)]"
                    >
                      Projet &amp; Client
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("sold")}
                      className="inline-flex items-center gap-1 hover:text-[var(--go-text)]"
                    >
                      Montant vendu (HT)
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("endDate")}
                      className="inline-flex items-center gap-1 hover:text-[var(--go-text)]"
                    >
                      Date de fin
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("progress")}
                      className="inline-flex items-center gap-1 hover:text-[var(--go-text)]"
                    >
                      Avancement
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-3 py-3">Équipe</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--go-border)]">
                {filteredProjects.map((p) => {
                  const isActive = p.id === activeProjectId;
                  const budgetState = getBudgetConsumptionState(
                    p.budget.totalActualHt,
                    p.budget.totalPreOpHt,
                    p.budget.consumedPct
                  );
                  const fs = p.ficheSummary;
                  const people = collectProjectPeople(p);
                  const endDateInfo = computeEndDateBadge(
                    fs?.endDate,
                    todayIso,
                    p.tasks.total > 0 && p.tasks.done === p.tasks.total
                  );
                  return (
                    <tr
                      key={p.id}
                      data-testid={`project-row-${p.codeProjet}`}
                      className={`transition-colors hover:bg-[var(--go-surface-subtle)]/60 ${
                        isActive ? "bg-[var(--go-primary-container)]/30" : ""
                      }`}
                    >
                      <td className="max-w-[260px] px-4 py-3">
                        <button
                          type="button"
                          onClick={() => void handleOpenProject(p.id, "/")}
                          className="group block w-full text-left"
                        >
                          <div className="flex items-center gap-2">
                            <span className="truncate font-bold text-[var(--go-text)] group-hover:text-[var(--go-primary)]">
                              {p.nomJeu}
                            </span>
                            <span className="shrink-0 rounded bg-[var(--go-surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                              {p.codeProjet}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-[var(--go-muted)]">
                            {(fs?.clients ?? [{ name: p.client }])
                              .map((c) => c.name)
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </button>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <p className="font-mono font-bold tabular-nums text-[var(--go-text)]">
                          {p.budget.totalSoldHt > 0
                            ? formatEur(p.budget.totalSoldHt)
                            : "—"}
                        </p>
                        <p
                          className={`font-mono text-[11px] tabular-nums ${budgetState.textClass}`}
                        >
                          {budgetState.label}
                        </p>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <p className="font-mono font-semibold tabular-nums text-[var(--go-text)]">
                          {endDateInfo.dateLabel}
                        </p>
                        {endDateInfo.countdown && (
                          <p className="font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                            {endDateInfo.countdown}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--go-surface-subtle)]">
                            <div
                              className="h-full rounded-full bg-[var(--go-primary)]"
                              style={{ width: `${p.tasks.progressPct}%` }}
                            />
                          </div>
                          <span className="font-mono font-semibold tabular-nums text-[var(--go-text)]">
                            {p.tasks.progressPct}%
                          </span>
                        </div>
                      </td>
                      <td className="max-w-[220px] px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          {people.slice(0, 3).map((person) => (
                            <span
                              key={person.id}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--go-border)] bg-[var(--go-surface)] py-0.5 pr-2 pl-1 text-[11px] text-[var(--go-text-secondary)]"
                            >
                              <AvatarDisplay
                                avatarId={person.avatarId}
                                avatarBg={person.avatarBg}
                                size="xs"
                              />
                              <span>{firstNameOf(person.name, person.email)}</span>
                            </span>
                          ))}
                          {people.length > 3 && (
                            <span className="font-mono text-[11px] text-[var(--go-muted)]">
                              +{people.length - 3}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {p.driveInternalRootId ? (
                            <a
                              href={`https://drive.google.com/drive/folders/${p.driveInternalRootId}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 text-xs font-semibold text-[var(--go-text)] hover:border-[var(--go-primary)]/50 hover:text-[var(--go-primary)]"
                            >
                              <FolderOpen className="h-3.5 w-3.5 text-[var(--go-primary)]" />
                              Drive
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenProject(p.id, "/drive")
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-dashed border-[var(--go-border-strong)] px-2.5 text-xs font-semibold text-[var(--go-muted)] hover:border-[var(--go-primary)]/50 hover:text-[var(--go-primary)]"
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              Drive
                            </button>
                          )}
                          <Button
                            variant="primary"
                            size="sm"
                            loading={openingId === p.id}
                            onClick={() => void handleOpenProject(p.id, "/")}
                            icon={<ArrowRight className="h-3 w-3" />}
                            iconPosition="right"
                          >
                            Ouvrir
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {shareTarget && (
        <ProjectShareModal
          projectId={shareTarget.id}
          projectLabel={shareTarget.label}
          open={Boolean(shareTarget)}
          onClose={() => setShareTarget(null)}
          onChanged={() => void loadProjects(true)}
        />
      )}
    </div>
  );
}
