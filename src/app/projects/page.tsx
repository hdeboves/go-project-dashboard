"use client";

import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  ArrowUpDown,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FolderKanban,
  GanttChartSquare,
  LayoutGrid,
  Mic,
  Plus,
  Rocket,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Table2,
  UserPlus,
  Users,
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
  Tabs,
  type TabItem,
} from "@/components/ui";
import { WorkspaceSmartChip } from "@/components/workspace";
import { toCents } from "@/lib/budget/calculator";
import {
  PROJECT_CATEGORIES,
  PROJECT_CATEGORY_META,
  RETRO_PHASE_STAGES,
  normalizeProjectCategory,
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

function formatEur(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const formatted = rounded
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  return `${formatted}\u00A0€`;
}

function healthBadgeMeta(health: "SAIN" | "VIGILANCE" | "CRITIQUE"): {
  label: string;
  tone: BadgeTone;
} {
  if (health === "CRITIQUE") {
    return { label: "Critique", tone: "danger" };
  }
  if (health === "VIGILANCE") {
    return { label: "Vigilance", tone: "warning" };
  }
  return { label: "Sain", tone: "success" };
}

function categoryBadgeTone(cat: ProjectCategory): BadgeTone {
  switch (cat) {
    case "JEU":
      return "primary";
    case "YOUTUBE":
      return "brand-go";
    case "PROD_CREA":
      return "brand-intrus";
    case "EVENEMENT":
      return "warning";
    case "SPONSOR":
      return "success";
  }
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
  const {
    status: shellStatus,
    refreshShell,
    selectProject,
    setWorkspaceOpen,
    setActiveWorkspaceTab,
  } = useShell();
  const sandboxMode = Boolean(shellStatus?.sandboxMode);
  const activeProjectId = shellStatus?.activeProjectId ?? null;

  const [projects, setProjects] = useState<PortfolioProjectItem[]>([]);
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [bootstrappingCristaline, setBootstrappingCristaline] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [sortBy, setSortBy] = useState<
    "health" | "client" | "progress" | "margin" | "sold"
  >("health");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [healthFilter, setHealthFilter] = useState<
    "ALL" | "SAIN" | "VIGILANCE" | "CRITIQUE"
  >("ALL");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | ProjectCategory>(
    "ALL"
  );
  const [archiveTab, setArchiveTab] = useState<"active" | "archived">("active");
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminScopeAll, setAdminScopeAll] = useState(false);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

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

  const [shareTarget, setShareTarget] = useState<{
    id: string;
    label: string;
  } | null>(null);

  const [talentToolOpen, setTalentToolOpen] = useState(false);
  const [talentProjectId, setTalentProjectId] = useState("");
  const [talentName, setTalentName] = useState("");
  const [addingTalent, setAddingTalent] = useState(false);

  const [securityToolOpen, setSecurityToolOpen] = useState(false);
  const [isoProjectId, setIsoProjectId] = useState("");
  const [isoInput, setIsoInput] = useState("Facture QF08_326018.pdf");
  const [isoResult, setIsoResult] = useState<{
    type: "ok" | "conflict";
    text: string;
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const openNewDrawerFromQuery = useCallback(() => {
    setProvisionDrive(Boolean(shellStatus?.googleConnected));
    setCreateOpen(true);
  }, [shellStatus?.googleConnected]);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const projectsUrl = adminScopeAll
        ? "/api/projects?scope=all"
        : "/api/projects";
      const projRes = await fetch(projectsUrl, { cache: "no-store" });
      if (projRes.ok) {
        const json = (await projRes.json()) as {
          projects: PortfolioProjectItem[];
          portfolioSummary?: PortfolioSummary;
          isAdmin?: boolean;
        };
        setProjects(json.projects);
        setSummary(json.portfolioSummary ?? null);
        setIsAdmin(Boolean(json.isAdmin));
        if (json.projects.length > 0) {
          setTalentProjectId((prev) => prev || json.projects[0].id);
          setIsoProjectId((prev) => prev || json.projects[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [adminScopeAll]);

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

  async function handleOpenWorkspacePanel(projectId: string) {
    if (projectId !== activeProjectId) {
      await selectProject(projectId);
    }
    setActiveWorkspaceTab("overview");
    setWorkspaceOpen(true);
  }

  async function handleBootstrapSandbox() {
    setBootstrapping(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/projects/bootstrap-sandbox", {
        method: "POST",
      });
      const json = (await res.json()) as {
        error?: string;
        internalNodesCount?: number;
        externalNodesCount?: number;
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text:
            json.error ??
            "Impossible d'initialiser le projet pilote. Vérifiez Google dans Paramètres.",
        });
      } else {
        const msg = `Projet pilote Caisse d'Épargne prêt (${json.internalNodesCount ?? 0} dossiers internes + ${json.externalNodesCount ?? 0} dossiers client).`;
        setFeedback({ type: "success", text: msg });
        showToast(msg);
        await loadProjects();
        await refreshShell();
        window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      }
    } finally {
      setBootstrapping(false);
    }
  }

  async function handleCreateCristaline() {
    setBootstrappingCristaline(true);
    setFeedback(null);
    try {
      const shouldProvisionDrive = Boolean(shellStatus?.googleConnected);
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codeProjet: "326018",
          client: "Cristaline",
          nomJeu: "Gaming",
          category: "JEU",
          seedBlankTemplates: true,
          isSandbox: sandboxMode,
          provisionDrive: shouldProvisionDrive,
          activateProject: true,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        project?: { id: string };
        provisioning?: {
          internalNodesCount?: number;
          externalNodesCount?: number;
          workspaceFiles?: {
            budgetSheetId?: string | null;
            retroplanningSheetId?: string | null;
            reportingSheetId?: string | null;
            weeklyTemplateSlidesId?: string | null;
            reportingTemplateSlidesId?: string | null;
          };
          warnings?: string[];
        } | null;
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text:
            json.error ??
            "Impossible de créer le projet Cristaline (326018). Vérifiez Google dans Paramètres.",
        });
      } else {
        const filesCreatedCount = json.provisioning?.workspaceFiles
          ? Object.values(json.provisioning.workspaceFiles).filter(Boolean)
              .length
          : 0;
        const driveDetails = json.provisioning
          ? ` — ${json.provisioning.internalNodesCount ?? 0} dossiers internes, ${json.provisioning.externalNodesCount ?? 0} dossiers client et ${filesCreatedCount} fichiers Google Workspace créés.`
          : " — Architecture prête (connectez Google dans Paramètres pour provisionner Drive).";
        const msg = `Projet Cristaline — Gaming (326018) créé et activé${driveDetails}`;
        setFeedback({ type: "success", text: msg });
        showToast(msg);
        await loadProjects();
        await refreshShell();
        window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      }
    } finally {
      setBootstrappingCristaline(false);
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
          isSandbox: sandboxMode,
          provisionDrive,
          activateProject: true,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        project?: { id: string };
        provisioning?: {
          internalNodesCount?: number;
          externalNodesCount?: number;
          workspaceFiles?: Record<string, string | null>;
        } | null;
        templatesSeeded?: {
          budgetLinesCount?: number;
          retroTasksCount?: number;
        };
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Impossible de créer le projet.",
        });
      } else {
        const catLabel = PROJECT_CATEGORY_META[category].label;
        const seededMsg =
          seedBlankTemplates && json.templatesSeeded
            ? ` (${json.templatesSeeded.budgetLinesCount ?? 0} postes budget + ${json.templatesSeeded.retroTasksCount ?? 0} tâches rétro)`
            : "";
        const filesCount = json.provisioning?.workspaceFiles
          ? Object.values(json.provisioning.workspaceFiles).filter(Boolean)
              .length
          : 0;
        const driveMsg = json.provisioning
          ? ` · ${json.provisioning.internalNodesCount ?? 0}+${json.provisioning.externalNodesCount ?? 0} dossiers Drive & ${filesCount} fichiers Workspace`
          : "";
        const msg = `Projet « ${client} — ${nomJeu} » (${catLabel}) créé et activé${seededMsg}${driveMsg}.`;
        setFeedback({ type: "success", text: msg });
        showToast(msg);
        setCodeProjet("");
        setClient("");
        setNomJeu("");
        setCreateOpen(false);
        await loadProjects();
        await refreshShell();
        window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleAddTalent(e: React.FormEvent) {
    e.preventDefault();
    if (!talentProjectId || !talentName.trim()) return;
    setAddingTalent(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${talentProjectId}/talents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ talentName }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Impossible d'ajouter ce talent.",
        });
      } else {
        const msg = `Dossiers créés pour « ${talentName} » dans Drive.`;
        setFeedback({ type: "success", text: msg });
        showToast(msg);
        setTalentName("");
        await loadProjects();
        await refreshShell();
        window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      }
    } finally {
      setAddingTalent(false);
    }
  }

  async function handleIsolationCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!isoProjectId) return;
    setIsoResult(null);
    const res = await fetch(`/api/projects/${isoProjectId}/isolation/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawText: isoInput,
        sourceLabel: "ui-isolation-tester",
      }),
    });
    const json = (await res.json()) as {
      error?: string;
      result?: { detectedCps?: string[] };
    };
    if (res.status === 409) {
      setIsoResult({
        type: "conflict",
        text: json.error ?? "Ce document appartient à un autre projet.",
      });
      await refreshShell();
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
    } else if (res.ok) {
      setIsoResult({
        type: "ok",
        text: `Aucun mélange détecté (codes trouvés : ${(json.result?.detectedCps ?? []).join(", ") || "aucun"}).`,
      });
    } else {
      setIsoResult({
        type: "conflict",
        text: json.error ?? "Erreur lors de la vérification.",
      });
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
          ? `Projet « ${p.client} — ${p.nomJeu} » archivé.`
          : `Projet « ${p.client} — ${p.nomJeu} » restauré dans les projets actifs.`;
        setFeedback({ type: "success", text: msg });
        showToast(msg, "success", {
          action: {
            label: "Annuler",
            onClick: () => {
              void handleToggleArchive(p, !nextArchived);
            },
          },
        });
        await loadProjects();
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
    const healthRank = { CRITIQUE: 0, VIGILANCE: 1, SAIN: 2 };
    const pool = archiveTab === "archived" ? archivedProjects : activeProjects;
    const matched = pool.filter((p) => {
      if (healthFilter !== "ALL" && p.health !== healthFilter) return false;
      if (
        categoryFilter !== "ALL" &&
        normalizeProjectCategory(p.category) !== categoryFilter
      ) {
        return false;
      }
      if (
        q &&
        !p.client.toLowerCase().includes(q) &&
        !p.nomJeu.toLowerCase().includes(q) &&
        !p.codeProjet.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const mult = sortDir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      if (sortBy === "health") {
        return (healthRank[a.health] - healthRank[b.health]) * mult;
      }
      if (sortBy === "client") {
        return a.client.localeCompare(b.client, "fr") * mult;
      }
      if (sortBy === "progress") {
        return (a.tasks.progressPct - b.tasks.progressPct) * mult;
      }
      if (sortBy === "margin") {
        const ma = a.budget.forecastMarginPct ?? a.budget.marginPct;
        const mb = b.budget.forecastMarginPct ?? b.budget.marginPct;
        return (ma - mb) * mult;
      }
      return (a.budget.totalSoldHt - b.budget.totalSoldHt) * mult;
    });
  }, [
    activeProjects,
    archivedProjects,
    archiveTab,
    healthFilter,
    categoryFilter,
    searchQuery,
    sortBy,
    sortDir,
  ]);

  function toggleSort(col: "health" | "client" | "progress" | "margin" | "sold") {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "health" || col === "client" ? "asc" : "desc");
    }
  }

  function handleExportCsv() {
    const headers = [
      "CP",
      "Client",
      "Jeu",
      "Santé",
      "Avancement %",
      "Tâches en retard",
      "Vendu HT (€)",
      "Prévu HT (€)",
      "Facturé HT (€)",
      "Consommé %",
      "Marge Atterrissage %",
      "Factures à valider",
      "CR Krisp",
    ];
    const rows = filteredProjects.map((p) => [
      p.codeProjet,
      p.client,
      p.nomJeu,
      p.health,
      p.tasks.progressPct,
      p.tasks.late,
      Math.round(p.budget.totalSoldHt),
      Math.round(p.budget.totalPreOpHt),
      Math.round(p.budget.totalActualHt),
      p.budget.consumedPct,
      p.budget.forecastMarginPct ?? p.budget.marginPct,
      p.pendingInvoicesCount,
      p._count.meetingNotes,
    ]);
    const csv =
      "\uFEFF" +
      [headers, ...rows]
        .map((r) =>
          r.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(";")
        )
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `portefeuille_projets_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Synthèse portefeuille exportée en CSV.");
  }

  const hasPilotProject = projects.some((p) => p.codeProjet === "326027");
  const hasCristalineProject = projects.some((p) => p.codeProjet === "326018");
  const totalAlerts =
    (summary?.totalPendingInvoices ?? 0) + (summary?.totalLateTasks ?? 0);

  const healthPool =
    archiveTab === "archived" ? archivedProjects : activeProjects;
  const healthTabItems: TabItem[] = useMemo(
    () => [
      { id: "ALL", label: "Tous", badge: healthPool.length },
      {
        id: "SAIN",
        label: "Sains",
        badge: healthPool.filter((p) => p.health === "SAIN").length,
      },
      {
        id: "VIGILANCE",
        label: "Vigilance",
        badge: healthPool.filter((p) => p.health === "VIGILANCE").length,
      },
      {
        id: "CRITIQUE",
        label: "Critiques",
        badge: healthPool.filter((p) => p.health === "CRITIQUE").length,
      },
    ],
    [healthPool]
  );

  function renderProjectCardContent(p: PortfolioProjectItem) {
    const isActive = p.id === activeProjectId;
    const hb = healthBadgeMeta(p.health);
    const cat = normalizeProjectCategory(p.category);
    const catMeta = PROJECT_CATEGORY_META[cat];
    const displayMarginPct = p.budget.forecastMarginPct ?? p.budget.marginPct;
    const budgetState = getBudgetConsumptionState(
      p.budget.totalActualHt,
      p.budget.totalPreOpHt,
      p.budget.consumedPct
    );
    let talents: string[] = [];
    try {
      const parsed = JSON.parse(p.talentsJson || "[]");
      if (Array.isArray(parsed)) talents = parsed;
    } catch {
      talents = [];
    }

    return (
      <>
        <div>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                tone="neutral"
                className="font-mono tabular-nums"
              >
                CP {p.codeProjet}
              </Badge>
              <Badge tone={categoryBadgeTone(cat)}>{catMeta.label}</Badge>
              <Badge tone={hb.tone} dot>
                {hb.label}
              </Badge>
              {p.isArchived && <Badge tone="neutral">Archivé</Badge>}
              {p.accessRole === "VIEWER" && (
                <Badge tone="warning">Vue seule</Badge>
              )}
            </div>
            {isActive && !p.isArchived && (
              <Badge tone="primary">Projet actif</Badge>
            )}
          </div>

          <h3 className="mt-2.5 text-base font-bold text-[var(--go-text)]">
            {p.client} — {p.nomJeu}
          </h3>

          {(p.owner || (p.members && p.members.length > 0)) && (
            <div className="mt-2 flex items-center gap-1.5">
              {p.owner && (
                <AvatarDisplay
                  avatarId={p.owner.avatarId}
                  avatarBg={p.owner.avatarBg}
                  size="xs"
                  title={`Propriétaire : ${p.owner.name}`}
                />
              )}
              {(p.members ?? []).slice(0, 3).map((m) => (
                <AvatarDisplay
                  key={m.id}
                  avatarId={m.user.avatarId}
                  avatarBg={m.user.avatarBg}
                  size="xs"
                  title={`${m.user.name} (${m.role === "EDITOR" ? "Vue & Gestion" : "Vue seule"})`}
                />
              ))}
            </div>
          )}

          {/* Compact Metrics Row */}
          <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold text-[var(--go-muted)] uppercase">
                Tâches (
                <span className="font-mono tabular-nums">
                  {p.tasks.done}/{p.tasks.total}
                </span>
                )
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--go-border-strong)]">
                  <div
                    className="h-full rounded-full bg-[var(--go-primary)]"
                    style={{ width: `${p.tasks.progressPct}%` }}
                  />
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-[var(--go-text)]">
                  {p.tasks.progressPct}%
                </span>
              </div>
              {p.tasks.nextMilestone ? (
                <p className="mt-1.5 flex items-center gap-1 truncate text-[11px] text-[var(--go-muted)]">
                  <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{p.tasks.nextMilestone.title}</span>
                </p>
              ) : null}
            </div>

            <div>
              <p className="text-[11px] font-semibold text-[var(--go-muted)] uppercase">
                Atterrissage · Marge{" "}
                <span className="font-mono font-bold tabular-nums text-[var(--go-text)]">
                  {displayMarginPct}%
                </span>
              </p>
              <p className="mt-1 text-xs font-bold text-[var(--go-text)]">
                <span className="font-mono tabular-nums">
                  {formatEur(p.budget.totalActualHt)}
                </span>{" "}
                <span className="font-mono font-normal tabular-nums text-[var(--go-muted)]">
                  / {formatEur(p.budget.totalSoldHt)}
                </span>
              </p>
              <div className="mt-1.5">
                <Badge
                  tone={budgetState.tone}
                  className="font-mono tabular-nums"
                >
                  {budgetState.label}
                </Badge>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <WorkspaceSmartChip
              app="drive"
              label="Workspace"
              status={p.driveInternalRootId ? "Connecté" : "Local"}
              tone={p.driveInternalRootId ? "success" : "neutral"}
              previewLabel="Ouvrir le panneau"
              onPreview={() => void handleOpenWorkspacePanel(p.id)}
              meta={{
                title: `${p.client} — ${p.nomJeu}`,
                description:
                  "Ouvrir le panneau contextuel Google Workspace (Drive 01..06, Gmail Draft-First, Agenda secondaire).",
                policyNote: "VERROU 02.1 · PROD IMMUABLE · Draft-First",
              }}
            />

            {p.pendingInvoicesCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  void handleOpenProject(p.id, "/budget?tab=invoices")
                }
                className="go-tactile inline-flex min-h-11 items-center rounded-full border border-amber-600/25 bg-[var(--go-warning-container)] px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[#92400E] hover:brightness-95 sm:min-h-7 dark:text-amber-300"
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
                className="go-tactile inline-flex min-h-11 items-center rounded-full border border-rose-600/25 bg-[var(--go-danger-container)] px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--go-danger-on-container)] hover:brightness-95 sm:min-h-7"
              >
                {p.tasks.late} retard{p.tasks.late > 1 ? "s" : ""}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleOpenProject(p.id, "/meetings")}
              className="go-tactile inline-flex min-h-11 items-center rounded-full border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--go-text-secondary)] hover:bg-[var(--go-surface-subtle)] sm:min-h-7"
            >
              {p._count.meetingNotes} CR
            </button>
          </div>

          {talents.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <Users
                className="h-3.5 w-3.5 text-[var(--go-muted)]"
                aria-hidden="true"
              />
              {talents.map((t) => (
                <Badge key={t} tone="neutral">
                  {t}
                </Badge>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--go-border)] pt-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <IconButton
              variant="secondary"
              aria-label={`Partager ${p.client} — ${p.nomJeu}`}
              title="Partager ce projet"
              onClick={() =>
                setShareTarget({
                  id: p.id,
                  label: `${p.client} — ${p.nomJeu} (CP ${p.codeProjet})`,
                })
              }
              icon={<Share2 className="h-4 w-4" />}
              className="h-11 w-11 sm:h-9 sm:w-9"
            />
            {p.accessRole !== "VIEWER" && (
              <IconButton
                variant="secondary"
                disabled={archivingId === p.id}
                aria-label={
                  p.isArchived
                    ? `Restaurer ${p.client}`
                    : `Archiver ${p.client}`
                }
                title={
                  p.isArchived ? "Restaurer ce projet" : "Archiver ce projet"
                }
                onClick={() => void handleToggleArchive(p, !p.isArchived)}
                icon={
                  p.isArchived ? (
                    <ArchiveRestore className="h-4 w-4" />
                  ) : (
                    <Archive className="h-4 w-4" />
                  )
                }
                className="h-11 w-11 sm:h-9 sm:w-9"
              />
            )}
            <IconButton
              variant="secondary"
              aria-label={`Budget de ${p.client}`}
              title="Budget"
              onClick={() => void handleOpenProject(p.id, "/budget")}
              icon={<FileSpreadsheet className="h-4 w-4" />}
              className="h-11 w-11 sm:h-9 sm:w-9"
            />
            <IconButton
              variant="secondary"
              aria-label={`Tâches de ${p.client}`}
              title="Tâches"
              onClick={() => void handleOpenProject(p.id, "/retroplanning")}
              icon={<GanttChartSquare className="h-4 w-4" />}
              className="h-11 w-11 sm:h-9 sm:w-9"
            />
            <IconButton
              variant="secondary"
              aria-label={`Comptes rendus Krisp de ${p.client}`}
              title="Comptes rendus Krisp"
              onClick={() => void handleOpenProject(p.id, "/meetings")}
              icon={<Mic className="h-4 w-4" />}
              className="h-11 w-11 sm:h-9 sm:w-9"
            />
          </div>

          <Button
            variant="primary"
            loading={openingId === p.id}
            onClick={() => void handleOpenProject(p.id, "/")}
            icon={<ArrowRight className="h-3.5 w-3.5" />}
            iconPosition="right"
            className="min-h-11 w-full sm:min-h-9 sm:w-auto"
          >
            Ouvrir la fiche projet
          </Button>
        </div>
      </>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Suspense fallback={null}>
        <NewProjectQueryWatcher onOpenNew={openNewDrawerFromQuery} />
      </Suspense>

      {/* Calm Executive Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
            Vue d&apos;ensemble · Tous les projets
          </h1>
          <p className="mt-1 text-sm text-[var(--go-muted)]">
            Pilotez la santé, l&apos;avancement et la rentabilité de tout le
            portefeuille agence d&apos;un seul coup d&apos;œil.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Button
              variant={adminScopeAll ? "tonal" : "secondary"}
              onClick={() => setAdminScopeAll((v) => !v)}
              data-testid="admin-scope-all-toggle"
              icon={<Building2 className="h-3.5 w-3.5" />}
              className="min-h-11 sm:min-h-9"
            >
              {adminScopeAll ? "Vue agence (Tous)" : "Vue agence (Admin)"}
            </Button>
          )}

          <Button
            variant="secondary"
            disabled={filteredProjects.length === 0}
            onClick={handleExportCsv}
            data-testid="export-portfolio-csv-btn"
            icon={
              <Download className="h-3.5 w-3.5 text-[var(--go-primary)]" />
            }
            className="min-h-11 sm:min-h-9"
          >
            Export CSV
          </Button>

          {!hasPilotProject && (
            <Button
              variant="secondary"
              loading={bootstrapping}
              onClick={() => void handleBootstrapSandbox()}
              data-testid="bootstrap-sandbox-btn"
              icon={<Rocket className="h-3.5 w-3.5 text-[var(--go-muted)]" />}
              className="min-h-11 sm:min-h-9"
            >
              {bootstrapping ? "Initialisation..." : "Pilote Caisse d'Épargne"}
            </Button>
          )}

          {!hasCristalineProject && (
            <Button
              variant="secondary"
              loading={bootstrappingCristaline}
              onClick={() => void handleCreateCristaline()}
              data-testid="bootstrap-cristaline-btn"
              title="Provisionner l'architecture complète Cristaline — Gaming (CP 326018) : 61 dossiers Drive internes, 8 dossiers client [EXT], Budget Sheet, Rétroplanning Sheet et modèles Weekly & Reporting"
              icon={
                <Sparkles className="h-3.5 w-3.5 text-[var(--go-primary)]" />
              }
              className="min-h-11 sm:min-h-9"
            >
              {bootstrappingCristaline
                ? "Création Cristaline (326018)..."
                : "Créer Cristaline (326018)"}
            </Button>
          )}

          <Button
            variant="secondary"
            data-testid="create-fast-no-drive-btn"
            onClick={() => {
              setProvisionDrive(false);
              setCreateOpen(true);
            }}
            title="Créer un projet léger sans créer de dossiers dans Google Drive — idéal pour suivre uniquement les factures, devis, budget et rétroplanning"
            icon={<Zap className="h-3.5 w-3.5 text-[var(--go-success)]" />}
            className="min-h-11 sm:min-h-9"
          >
            Projet rapide (sans Drive)
          </Button>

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
            className="min-h-11 sm:min-h-9"
          >
            {createOpen ? "Fermer" : "Nouveau projet"}
          </Button>
        </div>
      </div>

      {/* 1 Unified Portfolio Health Strip */}
      <Card
        as="section"
        padding="none"
        data-testid="portfolio-summary-strip"
        className="overflow-hidden"
      >
        <div className="grid grid-cols-1 divide-y divide-[var(--go-border)] sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
          <div className="p-5">
            <p className="text-xs font-medium text-[var(--go-muted)]">
              Projets suivis
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--go-text)]">
              {summary?.totalProjects ?? projects.length}
            </p>
            <p className="mt-1.5 text-xs text-[var(--go-muted)]">
              <span className="font-mono font-semibold tabular-nums text-[var(--go-success)]">
                {summary?.healthyCount ?? 0} sain(s)
              </span>
              {(summary?.watchCount ?? 0) > 0 && (
                <>
                  {" · "}
                  <span className="font-mono font-semibold tabular-nums text-[var(--go-warning)]">
                    {summary?.watchCount} vigilance
                  </span>
                </>
              )}
              {(summary?.criticalCount ?? 0) > 0 && (
                <>
                  {" · "}
                  <span className="font-mono font-semibold tabular-nums text-[var(--go-danger)]">
                    {summary?.criticalCount} critique
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-[var(--go-muted)]">
              Avancement moyen
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--go-text)]">
              {summary?.avgProgressPct ?? 0}%
            </p>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--go-surface-subtle)]">
              <div
                className="ease-out-quint h-full rounded-full bg-[var(--go-primary)] transition-[width] duration-300"
                style={{
                  width: `${Math.min(100, summary?.avgProgressPct ?? 0)}%`,
                }}
              />
            </div>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-[var(--go-muted)]">
              CA Vendu · Marge atterrissage
            </p>
            {(() => {
              const mPct =
                summary?.globalForecastMarginPct ??
                summary?.globalMarginPct ??
                0;
              const mHt = Math.round(
                ((summary?.totalSoldHt ?? 0) * mPct) / 100
              );
              const tone: BadgeTone =
                mPct >= 30 ? "success" : mPct >= 0 ? "warning" : "danger";
              return (
                <>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--go-text)]">
                      {formatEur(summary?.totalSoldHt ?? 0)}
                    </span>
                    <Badge tone={tone} className="font-mono tabular-nums">
                      {mPct}%
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--go-muted)]">
                    Marge :{" "}
                    <span className="font-mono tabular-nums">
                      {formatEur(mHt)}
                    </span>{" "}
                    · Engagé :{" "}
                    <span className="font-mono tabular-nums">
                      {formatEur(summary?.totalActualHt ?? 0)}
                    </span>
                  </p>
                </>
              );
            })()}
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-[var(--go-muted)]">
              Points d&apos;attention actifs
            </p>
            <p
              className={`mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums ${
                totalAlerts > 0
                  ? "text-[var(--go-danger)]"
                  : "text-[var(--go-success)]"
              }`}
            >
              {totalAlerts}
            </p>
            <p className="mt-1.5 text-xs text-[var(--go-muted)]">
              <span className="font-mono tabular-nums">
                {summary?.totalPendingInvoices ?? 0}
              </span>{" "}
              facture(s) à valider ·{" "}
              <span className="font-mono tabular-nums">
                {summary?.totalLateTasks ?? 0}
              </span>{" "}
              tâche(s) en retard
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
                    ? "Créer un projet complet (+ Google Drive)"
                    : "Créer un projet rapide (sans Google Drive)"}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--go-muted)]">
                  {provisionDrive
                    ? "Provisionne l'architecture complète : 61 dossiers Drive internes, 8 dossiers client [EXT], Google Sheets Budget & Rétroplanning et modèles Weekly / Reporting."
                    : "Aucun dossier ni fichier créé sur Google Drive — concentrez-vous directement sur les Factures (brouillons Gmail), Devis, Budget et Rétroplanning."}
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => setProvisionDrive(false)}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-8 ${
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
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-8 ${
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
                className="min-h-11 sm:min-h-10"
              />

              <Input
                type="text"
                required
                label="Client"
                placeholder="ex : Caisse d'Épargne"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                className="min-h-11 sm:min-h-10"
              />

              <Input
                type="text"
                required
                label="Opération / Jeu"
                placeholder="ex : Activation Fortnite"
                value={nomJeu}
                onChange={(e) => setNomJeu(e.target.value)}
                className="min-h-11 sm:min-h-10"
              />
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-[var(--go-text-secondary)]">
                Catégorie de projet (choisit le modèle de budget vierge)
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                {PROJECT_CATEGORIES.map((catId) => {
                  const meta = PROJECT_CATEGORY_META[catId];
                  const active = category === catId;
                  return (
                    <button
                      key={catId}
                      type="button"
                      data-testid={`project-category-${catId}`}
                      aria-pressed={active}
                      onClick={() => setCategory(catId)}
                      className={`go-tactile min-h-11 rounded-xl border p-3 text-left transition-all ${
                        active
                          ? "border-[var(--go-primary)] bg-[var(--go-primary-container)] ring-2 ring-[var(--go-primary)]/20"
                          : "border-[var(--go-border)] bg-[var(--go-surface-subtle)]/60 hover:border-[var(--go-primary)]/50"
                      }`}
                    >
                      <Badge tone={categoryBadgeTone(catId)}>
                        {meta.label}
                      </Badge>
                      <p className="mt-1.5 text-[11px] leading-snug text-[var(--go-muted)]">
                        {meta.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 30s Wizard */}
            <div className="grid gap-3 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3.5 md:grid-cols-4">
              <Select
                label="Avancement actuel du projet"
                hint="Les phases précédentes sont marquées « Terminé » et repliées."
                value={startPhaseValue}
                onChange={(e) => setStartPhaseValue(e.target.value)}
                data-testid="create-project-phase-select"
                className="min-h-11 text-xs sm:min-h-10"
              >
                {RETRO_PHASE_STAGES.map((stage, idx) => (
                  <option key={stage} value={String(idx)}>
                    {idx === 0
                      ? `Nouveau · ${stage}`
                      : `Déjà en cours · ${stage}`}
                  </option>
                ))}
                <option value="EMPTY">Planning vierge (0 tâche)</option>
              </Select>

              <Select
                label="Cloner la structure d'un projet"
                value={cloneFromProjectId}
                onChange={(e) => setCloneFromProjectId(e.target.value)}
                className="min-h-11 text-xs sm:min-h-10"
              >
                <option value="">— Utiliser les modèles vierges —</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.client} — {p.nomJeu} ({p.codeProjet})
                  </option>
                ))}
              </Select>

              <Input
                type="date"
                label="Date Kick-off (auto-planifie le rétro)"
                value={kickoffDate}
                onChange={(e) => setKickoffDate(e.target.value)}
                tabular
                className="min-h-11 text-xs sm:min-h-10"
              />

              <Input
                type="date"
                label="Date de lancement cible (optionnel)"
                value={launchDate}
                onChange={(e) => setLaunchDate(e.target.value)}
                tabular
                className="min-h-11 text-xs sm:min-h-10"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--go-border)] pt-4">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  role="switch"
                  aria-checked={seedBlankTemplates}
                  onClick={() => setSeedBlankTemplates((v) => !v)}
                  className="inline-flex min-h-11 items-center gap-2.5 rounded-lg px-1 text-left text-xs text-[var(--go-text)] sm:min-h-9"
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
                    className="h-3.5 w-3.5 shrink-0 text-[var(--go-primary)]"
                    aria-hidden="true"
                  />
                  <span>Modèles vierges auto (budget 0 € + rétroplanning)</span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={provisionDrive}
                  onClick={() => setProvisionDrive((v) => !v)}
                  className="inline-flex min-h-11 items-center gap-2.5 rounded-lg px-1 text-left text-xs text-[var(--go-text-secondary)] sm:min-h-9"
                >
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      provisionDrive
                        ? "bg-[var(--go-primary-solid)]"
                        : "bg-[var(--go-border-strong)]"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        provisionDrive ? "translate-x-4.5" : "translate-x-1"
                      }`}
                    />
                  </span>
                  <span>
                    Créer automatiquement l&apos;arborescence Google Drive
                  </span>
                </button>
              </div>

              <Button
                type="submit"
                variant="primary"
                loading={creating}
                data-testid="create-project-btn"
                className="min-h-11 w-full sm:min-h-9 sm:w-auto"
              >
                {creating ? "Création..." : "Créer le projet"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Portfolio Filter + View Toggle */}
      <Card as="section" padding="none" className="overflow-hidden">
        {/* Active vs Archived strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--go-border)] bg-[var(--go-surface-subtle)] px-5 py-2.5">
          <div
            role="tablist"
            aria-label="Filtrer projets actifs ou archivés"
            className="inline-flex rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={archiveTab === "active"}
              onClick={() => setArchiveTab("active")}
              data-testid="projects-tab-active"
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-8 ${
                archiveTab === "active"
                  ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                  : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
              }`}
            >
              Projets actifs (
              <span className="font-mono tabular-nums">
                {activeProjects.length}
              </span>
              )
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={archiveTab === "archived"}
              onClick={() => setArchiveTab("archived")}
              data-testid="projects-tab-archived"
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-8 ${
                archiveTab === "archived"
                  ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                  : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
              }`}
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              Archivés (
              <span className="font-mono tabular-nums">
                {archivedProjects.length}
              </span>
              )
            </button>
          </div>
          {archiveTab === "archived" && (
            <span className="text-[11px] text-[var(--go-muted)]">
              Les projets archivés sont exclus des KPIs actifs et du sélecteur
              latéral.
            </span>
          )}
        </div>

        {/* Health tabs & Search/Category/View controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--go-border)] px-5 py-2.5">
          <Tabs
            items={healthTabItems}
            value={healthFilter}
            onChange={(id) =>
              setHealthFilter(id as "ALL" | "SAIN" | "VIGILANCE" | "CRITIQUE")
            }
            variant="underline"
            ariaLabel="Filtrer par santé projet"
            className="min-w-0 [&_[role=tab]]:min-h-11 sm:[&_[role=tab]]:min-h-9"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filtrer par catégorie de projet"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as "ALL" | ProjectCategory)
              }
              containerClassName="w-44"
              className="min-h-11 text-xs font-medium sm:min-h-10"
            >
              <option value="ALL">Toutes catégories</option>
              {PROJECT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {PROJECT_CATEGORY_META[c].label}
                </option>
              ))}
            </Select>

            <Input
              type="text"
              aria-label="Rechercher un projet"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Client, jeu ou CP..."
              leftIcon={<Search className="h-3.5 w-3.5" />}
              containerClassName="w-48 sm:w-52"
              className="min-h-11 text-xs sm:min-h-10"
            />

            <div className="inline-flex rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-1">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                aria-label="Vue tableau"
                aria-pressed={viewMode === "table"}
                title="Vue tableau (portefeuille)"
                className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium sm:min-h-8 sm:min-w-8 ${
                  viewMode === "table"
                    ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-2xs"
                    : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Tableau</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                aria-label="Vue cartes"
                aria-pressed={viewMode === "cards"}
                title="Vue cartes"
                className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium sm:min-h-8 sm:min-w-8 ${
                  viewMode === "cards"
                    ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-2xs"
                    : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Cartes</span>
              </button>
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="grid gap-4 p-5 md:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : filteredProjects.length === 0 ? (
          <EmptyState
            icon={<FolderKanban className="h-5 w-5" />}
            title="Aucun projet correspondant"
            description="Ajustez vos filtres ou créez un nouveau projet."
            action={
              healthFilter !== "ALL" ||
              categoryFilter !== "ALL" ||
              searchQuery.trim().length > 0 ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setHealthFilter("ALL");
                    setCategoryFilter("ALL");
                    setSearchQuery("");
                  }}
                  className="min-h-11 sm:min-h-9"
                >
                  Réinitialiser les filtres
                </Button>
              ) : undefined
            }
            className="border-0 bg-transparent"
          />
        ) : viewMode === "table" ? (
          <>
            {/* Mobile (< md) stacked cards so 390px never overflows horizontally */}
            <div className="grid gap-4 p-4 md:hidden">
              {filteredProjects.map((p) => {
                const isActive = p.id === activeProjectId;
                return (
                  <Card
                    key={p.id}
                    data-testid={`project-mobile-card-${p.codeProjet}`}
                    className={`flex flex-col justify-between ${
                      isActive
                        ? "border-[var(--go-primary)]/40 bg-[var(--go-primary-container)]/25"
                        : ""
                    }`}
                  >
                    {renderProjectCardContent(p)}
                  </Card>
                );
              })}
            </div>

            {/* Desktop (md+) table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--go-border)] bg-[var(--go-surface-subtle)] text-[11px] font-semibold text-[var(--go-muted)]">
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("client")}
                        className="inline-flex items-center gap-1 hover:text-[var(--go-text)]"
                      >
                        Projet
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("health")}
                        className="inline-flex items-center gap-1 hover:text-[var(--go-text)]"
                      >
                        Santé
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
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("margin")}
                        className="inline-flex items-center gap-1 hover:text-[var(--go-text)]"
                      >
                        Budget &amp; Marge
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-3">Suivi</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--go-border)]">
                  {filteredProjects.map((p) => {
                    const isActive = p.id === activeProjectId;
                    const hb = healthBadgeMeta(p.health);
                    const cat = normalizeProjectCategory(p.category);
                    const catMeta = PROJECT_CATEGORY_META[cat];
                    const displayMarginPct =
                      p.budget.forecastMarginPct ?? p.budget.marginPct;
                    const budgetState = getBudgetConsumptionState(
                      p.budget.totalActualHt,
                      p.budget.totalPreOpHt,
                      p.budget.consumedPct
                    );

                    return (
                      <tr
                        key={p.id}
                        data-testid={`project-card-${p.codeProjet}`}
                        className={`transition-colors hover:bg-[var(--go-surface-subtle)]/60 ${
                          isActive ? "bg-[var(--go-primary-container)]/35" : ""
                        }`}
                      >
                        <td className="max-w-[230px] px-4 py-3">
                          <button
                            type="button"
                            onClick={() => void handleOpenProject(p.id, "/")}
                            className="group block w-full text-left"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                tone="neutral"
                                className="font-mono tabular-nums"
                              >
                                {p.codeProjet}
                              </Badge>
                              <Badge tone={categoryBadgeTone(cat)}>
                                {catMeta.shortLabel}
                              </Badge>
                              {isActive && !p.isArchived && (
                                <Badge tone="primary">Actif</Badge>
                              )}
                              {p.isArchived && (
                                <Badge tone="neutral">Archivé</Badge>
                              )}
                            </div>
                            <p className="mt-1 truncate font-semibold text-[var(--go-text)] group-hover:text-[var(--go-primary)]">
                              {p.client} — {p.nomJeu}
                            </p>
                            {(p.owner ||
                              (p.members && p.members.length > 0)) && (
                              <div className="mt-1 flex items-center gap-1">
                                {p.owner && (
                                  <AvatarDisplay
                                    avatarId={p.owner.avatarId}
                                    avatarBg={p.owner.avatarBg}
                                    size="xs"
                                    title={`Propriétaire : ${p.owner.name}`}
                                  />
                                )}
                                {(p.members ?? []).slice(0, 3).map((m) => (
                                  <AvatarDisplay
                                    key={m.id}
                                    avatarId={m.user.avatarId}
                                    avatarBg={m.user.avatarBg}
                                    size="xs"
                                    title={`${m.user.name} (${m.role === "EDITOR" ? "Vue & Gestion" : "Vue seule"})`}
                                  />
                                ))}
                                {p.accessRole === "VIEWER" && (
                                  <Badge tone="warning" className="ml-1">
                                    Vue seule
                                  </Badge>
                                )}
                              </div>
                            )}
                          </button>
                        </td>

                        <td className="px-3 py-3">
                          <Badge
                            tone={hb.tone}
                            dot
                            title={
                              p.healthReasons && p.healthReasons.length > 0
                                ? p.healthReasons.join(" · ")
                                : "Aucune alerte détectée"
                            }
                            className="cursor-help"
                          >
                            {hb.label}
                          </Badge>
                        </td>

                        <td className="max-w-[190px] px-3 py-3">
                          <div className="flex items-center gap-1.5">
                            <div className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-[var(--go-surface-subtle)]">
                              <div
                                className="h-full rounded-full bg-[var(--go-primary)]"
                                style={{ width: `${p.tasks.progressPct}%` }}
                              />
                            </div>
                            <span className="font-mono font-semibold tabular-nums text-[var(--go-text)]">
                              {p.tasks.progressPct}%
                            </span>
                            <span className="font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                              ({p.tasks.done}/{p.tasks.total})
                            </span>
                          </div>
                          {p.tasks.nextMilestone ? (
                            <p className="mt-1 flex items-center gap-1 truncate text-[11px] text-[var(--go-muted)]">
                              <Calendar
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {p.tasks.nextMilestone.title}
                              </span>
                            </p>
                          ) : (
                            <p className="mt-1 text-[11px] text-[var(--go-muted)]">
                              Aucun jalon
                            </p>
                          )}
                        </td>

                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-semibold text-[var(--go-text)]">
                            <span className="font-mono tabular-nums">
                              {formatEur(p.budget.totalActualHt)}
                            </span>{" "}
                            <span className="font-mono font-normal tabular-nums text-[var(--go-muted)]">
                              / {formatEur(p.budget.totalSoldHt)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                              className={`font-mono font-semibold tabular-nums ${budgetState.textClass}`}
                            >
                              {budgetState.label}
                            </span>
                            <span className="text-[var(--go-muted)]">
                              · Marge{" "}
                              <span
                                className={`font-mono font-semibold tabular-nums ${
                                  displayMarginPct >= 30
                                    ? "text-[var(--go-success)]"
                                    : displayMarginPct >= 0
                                      ? "text-[var(--go-primary)]"
                                      : "text-[var(--go-danger)]"
                                }`}
                              >
                                {displayMarginPct}%
                              </span>
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-3">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            {isActive && (
                              <WorkspaceSmartChip
                                app="drive"
                                label="Workspace"
                                status={p.driveInternalRootId ? "Prêt" : "Local"}
                                tone={
                                  p.driveInternalRootId ? "success" : "neutral"
                                }
                                onPreview={() =>
                                  void handleOpenWorkspacePanel(p.id)
                                }
                              />
                            )}
                            {p.pendingInvoicesCount > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleOpenProject(
                                    p.id,
                                    "/budget?tab=invoices"
                                  )
                                }
                                className="rounded-full border border-amber-600/25 bg-[var(--go-warning-container)] px-2 py-0.5 font-mono font-medium whitespace-nowrap tabular-nums text-[#92400E] hover:brightness-95 dark:text-amber-300"
                              >
                                {p.pendingInvoicesCount} fact.
                              </button>
                            )}
                            {p.tasks.late > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleOpenProject(
                                    p.id,
                                    "/retroplanning?filter=late"
                                  )
                                }
                                className="rounded-full border border-rose-600/25 bg-[var(--go-danger-container)] px-2 py-0.5 font-mono font-medium whitespace-nowrap tabular-nums text-[var(--go-danger-on-container)] hover:brightness-95"
                              >
                                {p.tasks.late} retard
                                {p.tasks.late > 1 ? "s" : ""}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenProject(p.id, "/meetings")
                              }
                              className="rounded-full border border-[var(--go-border)] bg-[var(--go-surface-subtle)] px-2 py-0.5 font-mono font-medium whitespace-nowrap tabular-nums text-[var(--go-text-secondary)] hover:bg-[var(--go-surface)]"
                            >
                              {p._count.meetingNotes} CR
                            </button>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <IconButton
                              variant="secondary"
                              size="sm"
                              aria-label={`Partager ${p.client}`}
                              title="Partager ce projet"
                              onClick={() =>
                                setShareTarget({
                                  id: p.id,
                                  label: `${p.client} — ${p.nomJeu} (CP ${p.codeProjet})`,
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
                                    ? `Restaurer ${p.client}`
                                    : `Archiver ${p.client}`
                                }
                                title={
                                  p.isArchived
                                    ? "Restaurer ce projet (désarchiver)"
                                    : "Archiver ce projet"
                                }
                                onClick={() =>
                                  void handleToggleArchive(p, !p.isArchived)
                                }
                                icon={
                                  p.isArchived ? (
                                    <ArchiveRestore className="h-3.5 w-3.5" />
                                  ) : (
                                    <Archive className="h-3.5 w-3.5" />
                                  )
                                }
                              />
                            )}
                            <IconButton
                              variant="secondary"
                              size="sm"
                              aria-label={`Budget de ${p.client}`}
                              title="Budget"
                              onClick={() =>
                                void handleOpenProject(p.id, "/budget")
                              }
                              icon={<FileSpreadsheet className="h-3.5 w-3.5" />}
                            />
                            <IconButton
                              variant="secondary"
                              size="sm"
                              aria-label={`Tâches de ${p.client}`}
                              title="Tâches"
                              onClick={() =>
                                void handleOpenProject(p.id, "/retroplanning")
                              }
                              icon={
                                <GanttChartSquare className="h-3.5 w-3.5" />
                              }
                            />
                            <IconButton
                              variant="secondary"
                              size="sm"
                              aria-label={`CR Krisp de ${p.client}`}
                              title="CR Krisp"
                              onClick={() =>
                                void handleOpenProject(p.id, "/meetings")
                              }
                              icon={<Mic className="h-3.5 w-3.5" />}
                            />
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
          </>
        ) : (
          <div className="grid gap-4 p-5 md:grid-cols-2">
            {filteredProjects.map((p) => {
              const isActive = p.id === activeProjectId;
              return (
                <Card
                  key={p.id}
                  data-testid={`project-card-${p.codeProjet}`}
                  className={`flex flex-col justify-between transition-all ${
                    isActive
                      ? "border-[var(--go-primary)]/40 bg-[var(--go-primary-container)]/25"
                      : ""
                  }`}
                >
                  {renderProjectCardContent(p)}
                </Card>
              );
            })}
          </div>
        )}
      </Card>

      {/* Secondary Admin Accordions (Add Talent + Anti-Mixing Check) */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card padding="none" className="overflow-hidden">
          <button
            type="button"
            onClick={() => setTalentToolOpen((v) => !v)}
            aria-expanded={talentToolOpen}
            className="flex min-h-11 w-full items-center justify-between px-5 py-3.5 text-left transition-colors hover:bg-[var(--go-surface-subtle)]"
          >
            <div className="flex items-center gap-2">
              <UserPlus
                className="h-4 w-4 text-[var(--go-primary)]"
                aria-hidden="true"
              />
              <span className="text-xs font-semibold text-[var(--go-text)]">
                Ajouter un talent / créateur (dossiers Drive auto)
              </span>
            </div>
            {talentToolOpen ? (
              <ChevronUp className="h-4 w-4 text-[var(--go-muted)]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[var(--go-muted)]" />
            )}
          </button>

          {talentToolOpen && (
            <form
              onSubmit={handleAddTalent}
              className="space-y-3 border-t border-[var(--go-border)] p-5"
            >
              <Select
                aria-label="Projet cible pour le talent"
                value={talentProjectId}
                onChange={(e) => setTalentProjectId(e.target.value)}
                className="min-h-11 text-xs sm:min-h-10"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.client} — {p.nomJeu} (CP {p.codeProjet})
                  </option>
                ))}
              </Select>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  type="text"
                  required
                  aria-label="Nom du talent"
                  placeholder="Nom du talent (ex : Kalut...)"
                  value={talentName}
                  onChange={(e) => setTalentName(e.target.value)}
                  containerClassName="min-w-0 flex-1"
                  className="min-h-11 text-xs sm:min-h-10"
                />
                <Button
                  type="submit"
                  variant="primary"
                  loading={addingTalent}
                  disabled={!talentProjectId}
                  data-testid="add-talent-btn"
                  className="min-h-11 sm:min-h-10"
                >
                  {addingTalent ? "Création..." : "Créer"}
                </Button>
              </div>
            </form>
          )}
        </Card>

        {sandboxMode && (
          <Card padding="none" className="overflow-hidden">
            <button
              type="button"
              onClick={() => setSecurityToolOpen((v) => !v)}
              aria-expanded={securityToolOpen}
              className="flex min-h-11 w-full items-center justify-between px-5 py-3.5 text-left transition-colors hover:bg-[var(--go-surface-subtle)]"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className="h-4 w-4 text-[var(--go-success)]"
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-[var(--go-text)]">
                  Vérifier un document (anti-mélange CP · outil pilote)
                </span>
              </div>
              {securityToolOpen ? (
                <ChevronUp className="h-4 w-4 text-[var(--go-muted)]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[var(--go-muted)]" />
              )}
            </button>

            {securityToolOpen && (
              <form
                onSubmit={handleIsolationCheck}
                className="space-y-3 border-t border-[var(--go-border)] p-5"
              >
                <Select
                  aria-label="Projet cible pour vérification anti-mélange"
                  value={isoProjectId}
                  onChange={(e) => setIsoProjectId(e.target.value)}
                  className="min-h-11 text-xs sm:min-h-10"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      CP {p.codeProjet} — {p.client}
                    </option>
                  ))}
                </Select>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    type="text"
                    aria-label="Nom ou texte du document à vérifier"
                    value={isoInput}
                    onChange={(e) => setIsoInput(e.target.value)}
                    tabular
                    containerClassName="min-w-0 flex-1"
                    className="min-h-11 text-xs sm:min-h-10"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={!isoProjectId}
                    data-testid="check-isolation-btn"
                    className="min-h-11 sm:min-h-10"
                  >
                    Tester
                  </Button>
                </div>
                {isoResult && (
                  <div
                    data-testid="isolation-check-result"
                    className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                      isoResult.type === "conflict"
                        ? "border-rose-600/25 bg-[var(--go-danger-container)] text-[var(--go-danger-on-container)]"
                        : "border-emerald-600/25 bg-[var(--go-success-container)] text-[#047857] dark:text-emerald-300"
                    }`}
                  >
                    {isoResult.type === "conflict" ? (
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ShieldCheck
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{isoResult.text}</span>
                  </div>
                )}
              </form>
            )}
          </Card>
        )}
      </div>

      {shareTarget && (
        <ProjectShareModal
          projectId={shareTarget.id}
          projectLabel={shareTarget.label}
          open={Boolean(shareTarget)}
          onClose={() => setShareTarget(null)}
          onChanged={() => void loadProjects()}
        />
      )}
    </div>
  );
}
