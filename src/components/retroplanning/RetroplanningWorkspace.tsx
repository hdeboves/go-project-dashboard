"use client";

import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GanttChartSquare,
  History,
  Kanban,
  ListTodo,
  Lock,
  RefreshCw,
  Settings,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useShell } from "@/components/ShellContext";
import {
  GanttBoard,
  type RetroTaskView,
} from "@/components/retroplanning/GanttBoard";
import {
  SnapshotComparator,
  type RetroSnapshotView,
  type SnapshotComparisonView,
} from "@/components/retroplanning/SnapshotComparator";
import {
  VeilleProposalPanel,
  type RetroProposalView,
} from "@/components/retroplanning/VeilleProposalPanel";
import { RetroTemplateEditor } from "@/components/templates/RetroTemplateEditor";
import { WorkspaceSmartChip } from "@/components/workspace/WorkspaceSmartChip";
import {
  fetchWithDedup,
  getTabCache,
  setTabCache,
} from "@/lib/client/tab-cache";
import { showToast } from "@/lib/toast";

type AsanaTab = "list" | "kanban" | "timeline" | "ai" | "history" | "template";

export function RetroplanningWorkspace() {
  const searchParams = useSearchParams();
  const {
    status: shellStatus,
    loading: shellLoading,
    setWorkspaceOpen,
    setActiveWorkspaceTab,
  } = useShell();
  const queryProjectId = searchParams.get("projectId");
  const queryTab = searchParams.get("tab");
  const queryOnlyMine = searchParams.get("mine") === "1";
  const queryTaskId = searchParams.get("taskId");
  const queryFilter = searchParams.get("filter");
  const queryNew = searchParams.get("new") === "1";
  const initialStatusFilter =
    queryFilter === "late"
      ? "LATE"
      : queryFilter === "in_progress"
        ? "EN_COURS"
        : queryFilter === "client"
          ? "EN_ATTENTE_CLIENT"
          : "ALL";
  const initialTab: AsanaTab =
    queryTab === "list" ||
    queryTab === "timeline" ||
    queryTab === "ai" ||
    queryTab === "history" ||
    queryTab === "template"
      ? queryTab
      : "kanban";

  const [activeTab, setActiveTab] = useState<AsanaTab>(initialTab);
  const [syncMenuOpen, setSyncMenuOpen] = useState(false);
  const [confirmClearDates, setConfirmClearDates] = useState(false);
  const hasLoadedOnceRef = useRef(false);
  const [lastQueryTab, setLastQueryTab] = useState(queryTab);
  if (lastQueryTab !== queryTab) {
    setLastQueryTab(queryTab);
    if (
      queryTab === "kanban" ||
      queryTab === "timeline" ||
      queryTab === "ai" ||
      queryTab === "history" ||
      queryTab === "template" ||
      queryTab === "list"
    ) {
      setActiveTab(queryTab);
    }
  }
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectLabel, setProjectLabel] = useState("");
  const [retroSheetId, setRetroSheetId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<RetroTaskView[]>([]);
  const [proposals, setProposals] = useState<RetroProposalView[]>([]);
  const [snapshots, setSnapshots] = useState<RetroSnapshotView[]>([]);
  const [comparison, setComparison] = useState<SnapshotComparisonView | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [exportingSheet, setExportingSheet] = useState(false);
  const [applyingTemplate, setApplyingTemplate] = useState(false);
  const [dateToolsOpen, setDateToolsOpen] = useState(false);
  const [calibrateOpen, setCalibrateOpen] = useState(false);
  const [calibratePhase, setCalibratePhase] = useState("");
  const [calibratePriorMode, setCalibratePriorMode] = useState<
    "MARK_DONE" | "DELETE"
  >("MARK_DONE");
  const [calibrating, setCalibrating] = useState(false);
  const [anchorDate, setAnchorDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [shiftDays, setShiftDays] = useState("7");
  const [shiftingDates, setShiftingDates] = useState(false);
  const [runningVeille, setRunningVeille] = useState(false);
  const [creatingSnapshot, setCreatingSnapshot] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [setupRequiredMsg, setSetupRequiredMsg] = useState<string | null>(null);
  const [cpConflictMsg, setCpConflictMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const activeShellProjectId = shellStatus?.activeProjectId ?? null;
  const activeShellGoogleConnected = shellStatus?.googleConnected ?? true;
  const resolvedTargetId = queryProjectId || activeShellProjectId || null;

  const loadAll = useCallback(
    async (syncFromSheet = false) => {
      if (shellLoading && !queryProjectId && !activeShellProjectId) {
        return;
      }

      const targetId = resolvedTargetId;
      if (!targetId) {
        setProjectId(null);
        setRetroSheetId(null);
        setTasks([]);
        setProposals([]);
        setSnapshots([]);
        setLoading(false);
        return;
      }

      setProjectId(targetId);
      const proj = shellStatus?.projects.find((p) => p.id === targetId);
      if (proj) {
        setProjectLabel(
          `${proj.client} — ${proj.nomJeu} (CP ${proj.codeProjet})`
        );
        setRetroSheetId(proj.retroplanningSheetId ?? null);
      }

      if (shellStatus && !activeShellGoogleConnected) {
        setSetupRequiredMsg(
          "Connectez Google Workspace dans Paramètres pour synchroniser le planning avec Google Sheets."
        );
      } else {
        setSetupRequiredMsg(null);
      }

      const cacheKey = `retro:${targetId}`;
      type RetroPayload = {
        tasks?: RetroTaskView[];
        proposals?: RetroProposalView[];
        snapshots?: RetroSnapshotView[];
        project?: { retroplanningSheetId?: string | null };
        error?: string;
        code?: string;
      };

      // Stale-while-revalidate: hydrate in 0ms from in-memory tab cache if present
      if (!syncFromSheet) {
        const cached = getTabCache<RetroPayload>(cacheKey);
        if (cached && cached.tasks) {
          setRetroSheetId(cached.project?.retroplanningSheetId ?? null);
          setTasks(cached.tasks);
          setProposals(cached.proposals ?? []);
          setSnapshots(cached.snapshots ?? []);
          hasLoadedOnceRef.current = true;
          setLoading(false);
        } else if (!hasLoadedOnceRef.current) {
          setLoading(true);
        }
      }

      try {
        let json: RetroPayload | null = null;
        let status = 200;

        if (!syncFromSheet) {
          json = await fetchWithDedup<RetroPayload>(cacheKey, async () => {
            const res = await fetch(
              `/api/projects/${targetId}/retroplanning`,
              { cache: "no-store" }
            );
            status = res.status;
            const body = (await res.json()) as RetroPayload;
            return res.ok ? body : null;
          });
        } else {
          const res = await fetch(
            `/api/projects/${targetId}/retroplanning?syncFromSheet=1`,
            { cache: "no-store" }
          );
          status = res.status;
          const body = (await res.json()) as RetroPayload;
          if (res.ok) {
            setTabCache(cacheKey, body);
            json = body;
          } else {
            json = body;
          }
        }

        if (status === 412) {
          setSetupRequiredMsg(
            json?.error ?? "Connectez Google Workspace dans Paramètres."
          );
          return;
        }
        if (!json) {
          if (!hasLoadedOnceRef.current) {
            setFeedback({
              type: "error",
              text: "Impossible de charger le planning.",
            });
          }
          return;
        }

        setRetroSheetId(json.project?.retroplanningSheetId ?? null);
        setTasks(json.tasks ?? []);
        setProposals(json.proposals ?? []);
        setSnapshots(json.snapshots ?? []);
        hasLoadedOnceRef.current = true;
        if (syncFromSheet) {
          showToast("Planning synchronisé depuis Google Sheets.");
        }
      } finally {
        setLoading(false);
        setSyncingSheet(false);
      }
    },
    [
      queryProjectId,
      shellLoading,
      activeShellProjectId,
      activeShellGoogleConnected,
      resolvedTargetId,
      shellStatus,
    ]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadAll(false);
    };
    void init();
    const onRefresh = () => void loadAll(false);
    window.addEventListener("go:shell-refresh", onRefresh);
    return () => {
      active = false;
      window.removeEventListener("go:shell-refresh", onRefresh);
    };
  }, [loadAll]);

  function handleApiError(
    status: number,
    json: { error?: string; code?: string }
  ) {
    if (status === 412) {
      setSetupRequiredMsg(
        json.error ?? "Connectez Google Workspace / IA dans Paramètres."
      );
      return;
    }
    if (status === 409 && json.code === "CP_CONFLICT") {
      setCpConflictMsg(
        json.error ?? "Document bloqué : appartient à un autre projet."
      );
      return;
    }
    const msg = json.error ?? "Une erreur est survenue.";
    setFeedback({ type: "error", text: msg });
    showToast(msg, "error");
  }

  async function handleSyncFromSheet() {
    if (!projectId) return;
    setSyncingSheet(true);
    setFeedback(null);
    await loadAll(true);
  }

  async function handleExportToGoogleSheet() {
    if (!projectId) return;
    setExportingSheet(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/retroplanning/export-sheet`,
        { method: "POST" }
      );
      const json = (await res.json()) as {
        spreadsheetId?: string;
        webViewLink?: string;
        created?: boolean;
        tasksCount?: number;
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      if (json.spreadsheetId) {
        setRetroSheetId(json.spreadsheetId);
      }
      const msg = json.created
        ? `Google Sheet créé dans le Drive (${json.tasksCount ?? 0} tâches exportées).`
        : `Google Sheet actualisé dans le Drive (${json.tasksCount ?? 0} tâches synchronisées).`;
      setFeedback({ type: "success", text: msg });
      showToast(msg);
      await loadAll(false);
    } finally {
      setExportingSheet(false);
    }
  }

  async function handleApplyBlankRetroTemplate(replaceExisting = false) {
    if (!projectId) return;
    setApplyingTemplate(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/retroplanning`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPLY_BLANK_TEMPLATE",
          replaceExisting,
        }),
      });
      const json = (await res.json()) as {
        createdCount?: number;
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      showToast(
        `Modèle de rétroplanning vierge appliqué (${json.createdCount ?? 0} tâches sans dates).`
      );
      await loadAll(false);
    } finally {
      setApplyingTemplate(false);
    }
  }

  async function handleDateToolAction(payload: {
    deltaDays?: number;
    anchorStartDate?: string;
    clearDates?: boolean;
  }) {
    if (!projectId) return;
    setShiftingDates(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/retroplanning`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SHIFT_DATES", ...payload }),
      });
      const json = (await res.json()) as { error?: string; code?: string };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      showToast(
        payload.clearDates
          ? "Toutes les dates ont été effacées."
          : payload.anchorStartDate
            ? `Planning daté à partir du ${payload.anchorStartDate}.`
            : `Toutes les dates décalées de ${payload.deltaDays} jour(s).`
      );
      setDateToolsOpen(false);
      await loadAll(false);
    } finally {
      setShiftingDates(false);
    }
  }

  async function handleCreateTask(payload: {
    phase: string;
    etape: string;
    tache: string;
    owner?: string;
    ownerUserId?: string | null;
    startDate?: string;
    endDate?: string;
    status: string;
    isMilestone: boolean;
    milestoneType?: string | null;
    detailsJson?: string;
    insertPosition?: "TOP" | "BOTTOM";
  }): Promise<RetroTaskView | null> {
    if (!projectId) return null;
    setFeedback(null);
    const res = await fetch(`/api/projects/${projectId}/retroplanning`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as {
      task?: RetroTaskView;
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      handleApiError(res.status, json);
      return null;
    }
    if (json.task) {
      const createdTask = json.task;
      setTasks((prev) => {
        const next =
          payload.insertPosition === "BOTTOM"
            ? [...prev, createdTask]
            : [createdTask, ...prev];
        setTabCache(`retro:${projectId}`, {
          tasks: next,
          proposals,
          snapshots,
          project: { retroplanningSheetId: retroSheetId },
        });
        return next;
      });
      showToast(`Tâche « ${payload.tache} » ajoutée.`);
      return createdTask;
    }
    await loadAll(false);
    showToast(`Tâche « ${payload.tache} » ajoutée.`);
    return null;
  }

  async function handleUpdateTask(payload: {
    id: string;
    phase?: string;
    etape?: string;
    tache?: string;
    owner?: string;
    startDate?: string | null;
    endDate?: string | null;
    status?: string;
    isMilestone?: boolean;
    milestoneType?: string | null;
    detailsJson?: string;
    sortOrder?: number;
    expectedUpdatedAt?: string;
  }): Promise<boolean> {
    if (!projectId) return false;
    setFeedback(null);

    // Optimistic UI: move/update card in 0ms before server responds
    let previousTask: RetroTaskView | null = null;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== payload.id) return t;
        previousTask = t;
        return {
          ...t,
          ...(payload.phase !== undefined ? { phase: payload.phase } : {}),
          ...(payload.etape !== undefined ? { etape: payload.etape } : {}),
          ...(payload.tache !== undefined ? { tache: payload.tache } : {}),
          ...(payload.owner !== undefined ? { owner: payload.owner || null } : {}),
          ...(payload.startDate !== undefined
            ? { startDate: payload.startDate }
            : {}),
          ...(payload.endDate !== undefined ? { endDate: payload.endDate } : {}),
          ...(payload.status !== undefined ? { status: payload.status } : {}),
          ...(payload.isMilestone !== undefined
            ? { isMilestone: payload.isMilestone }
            : {}),
          ...(payload.milestoneType !== undefined
            ? { milestoneType: payload.milestoneType }
            : {}),
          ...(payload.detailsJson !== undefined
            ? { detailsJson: payload.detailsJson }
            : {}),
          ...(payload.sortOrder !== undefined
            ? { sortOrder: payload.sortOrder }
            : {}),
        };
      })
    );

    const res = await fetch(`/api/projects/${projectId}/retroplanning`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as {
      task?: RetroTaskView;
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      if (previousTask) {
        const snapshot = previousTask;
        setTasks((prev) =>
          prev.map((t) => (t.id === payload.id ? snapshot : t))
        );
      }
      handleApiError(res.status, json);
      return false;
    }
    if (json.task) {
      const saved = json.task;
      setTasks((prev) => {
        const next = prev.map((t) => (t.id === saved.id ? saved : t));
        setTabCache(`retro:${projectId}`, {
          tasks: next,
          proposals,
          snapshots,
          project: { retroplanningSheetId: retroSheetId },
        });
        return next;
      });
    }
    return true;
  }

  async function handleDeleteTask(taskId: string) {
    if (!projectId) return;
    setFeedback(null);

    let removedTask: RetroTaskView | null = null;
    let removedIdx = -1;
    setTasks((prev) => {
      removedIdx = prev.findIndex((t) => t.id === taskId);
      if (removedIdx !== -1) removedTask = prev[removedIdx];
      const next = prev.filter((t) => t.id !== taskId);
      setTabCache(`retro:${projectId}`, {
        tasks: next,
        proposals,
        snapshots,
        project: { retroplanningSheetId: retroSheetId },
      });
      return next;
    });

    const res = await fetch(
      `/api/projects/${projectId}/retroplanning?taskId=${encodeURIComponent(taskId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      showToast("Tâche supprimée.", "info");
    } else {
      if (removedTask) {
        const restored = removedTask;
        const idx = removedIdx;
        setTasks((prev) => {
          const next = [...prev];
          next.splice(Math.max(0, Math.min(idx, next.length)), 0, restored);
          return next;
        });
      }
      const json = (await res.json()) as { error?: string; code?: string };
      handleApiError(res.status, json);
    }
  }

  async function handleCalibratePhase() {
    if (!projectId || !calibratePhase) return;
    setCalibrating(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/retroplanning`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CALIBRATE_PHASE",
          currentPhase: calibratePhase,
          priorMode: calibratePriorMode,
        }),
      });
      const json = (await res.json()) as {
        affectedCount?: number;
        priorPhasesCount?: number;
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      const count = json.affectedCount ?? 0;
      const msg =
        calibratePriorMode === "DELETE"
          ? `${count} tâche(s) des phases précédentes supprimée(s).`
          : `${count} tâche(s) des phases précédentes marquée(s) « Terminé » et repliée(s).`;
      showToast(msg);
      setCalibrateOpen(false);
      await loadAll(false);
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
    } finally {
      setCalibrating(false);
    }
  }

  async function handleCompletePhase(phaseName: string) {
    if (!projectId) return;
    setFeedback(null);
    const previousTasks = tasks;
    setTasks((prev) =>
      prev.map((t) =>
        t.phase === phaseName ? { ...t, status: "TERMINE" } : t
      )
    );
    const res = await fetch(`/api/projects/${projectId}/retroplanning`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "COMPLETE_PHASE", phase: phaseName }),
    });
    const json = (await res.json()) as {
      updatedCount?: number;
      tasks?: RetroTaskView[];
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      setTasks(previousTasks);
      handleApiError(res.status, json);
      return;
    }
    if (json.tasks) setTasks(json.tasks);
    showToast(`Phase « ${phaseName} » marquée terminée (${json.updatedCount ?? 0} tâche(s)).`);
  }

  async function handleDeletePhase(phaseName: string) {
    if (!projectId) return;
    setFeedback(null);
    const previousTasks = tasks;
    setTasks((prev) => prev.filter((t) => t.phase !== phaseName));
    const res = await fetch(`/api/projects/${projectId}/retroplanning`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "DELETE_PHASE", phase: phaseName }),
    });
    const json = (await res.json()) as {
      deletedCount?: number;
      tasks?: RetroTaskView[];
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      setTasks(previousTasks);
      handleApiError(res.status, json);
      return;
    }
    if (json.tasks) setTasks(json.tasks);
    showToast(
      `Phase « ${phaseName} » supprimée (${json.deletedCount ?? 0} tâche(s)).`,
      "info"
    );
  }

  async function handleRunVeille() {
    if (!projectId) return;
    setRunningVeille(true);
    setFeedback(null);
    setCpConflictMsg(null);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/retroplanning/veille`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ includeDrive: true }),
        }
      );
      const json = (await res.json()) as {
        proposals?: RetroProposalView[];
        blockedConflicts?: Array<{ reason: string }>;
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      if (json.blockedConflicts && json.blockedConflicts.length > 0) {
        setCpConflictMsg(json.blockedConflicts.map((c) => c.reason).join(" | "));
      }
      showToast(
        `Analyse terminée : ${json.proposals?.length ?? 0} suggestion(s) trouvée(s).`
      );
      await loadAll(false);
    } finally {
      setRunningVeille(false);
    }
  }

  async function handleApplyProposal(
    proposalId: string,
    overrides: { proposedStatus?: string; proposedEndDate?: string }
  ) {
    if (!projectId) return;
    setFeedback(null);
    const res = await fetch(
      `/api/projects/${projectId}/retroplanning/proposals/${proposalId}/apply`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "APPLY", ...overrides }),
      }
    );
    const json = (await res.json()) as { error?: string; code?: string };
    if (!res.ok) {
      handleApiError(res.status, json);
      return;
    }
    showToast("Mise à jour appliquée au planning et à l'agenda.");
    await loadAll(false);
  }

  async function handleDismissProposal(proposalId: string) {
    if (!projectId) return;
    setFeedback(null);
    const res = await fetch(
      `/api/projects/${projectId}/retroplanning/proposals/${proposalId}/apply`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DISMISS" }),
      }
    );
    const json = (await res.json()) as { error?: string; code?: string };
    if (!res.ok) {
      handleApiError(res.status, json);
      return;
    }
    showToast("Suggestion ignorée.", "info");
    await loadAll(false);
  }

  async function handleCreateSnapshot() {
    if (!projectId) return;
    setCreatingSnapshot(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/retroplanning/snapshots`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );
      const json = (await res.json()) as {
        fileName?: string;
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      showToast(`Archive créée : ${json.fileName ?? "OK"}`);
      await loadAll(false);
    } finally {
      setCreatingSnapshot(false);
    }
  }

  async function handleCompareSnapshots(fromId: string, toId: string) {
    if (!projectId) return;
    setComparing(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/retroplanning/snapshots?fromId=${encodeURIComponent(fromId)}&toId=${encodeURIComponent(toId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as {
        comparison?: SnapshotComparisonView;
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      setComparison(json.comparison ?? null);
    } finally {
      setComparing(false);
    }
  }

  const pendingProposalsCount = proposals.filter(
    (p) => p.status === "PENDING"
  ).length;
  const doneCount = tasks.filter((t) => t.status === "TERMINE").length;
  const orderedPhases: string[] = [];
  for (const t of tasks) {
    if (t.phase && !orderedPhases.includes(t.phase)) {
      orderedPhases.push(t.phase);
    }
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Tâches &amp; Planning
            </h1>
            {tasks.length > 0 && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {doneCount} / {tasks.length} terminées
              </span>
            )}
            <Link
              href="/drive"
              data-testid="retroplanning-lock-banner"
              title="Planning interne uniquement — jamais synchronisé en continu au client (export PDF manuel dans Drive)"
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <Lock className="h-3 w-3 text-slate-500 dark:text-slate-400" />
              Privé agence
            </Link>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {projectLabel || "Sélectionnez un projet dans le menu de gauche."}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <WorkspaceSmartChip
              app="sheets"
              label="Sheet 02.1"
              status={retroSheetId ? "Lié" : "À lier"}
              tone={retroSheetId ? "success" : "neutral"}
              href={
                retroSheetId
                  ? `https://docs.google.com/spreadsheets/d/${retroSheetId}/edit`
                  : undefined
              }
              onPreview={() => {
                setActiveWorkspaceTab("drive");
                setWorkspaceOpen(true);
              }}
              previewLabel="Ouvrir panneau Workspace"
              meta={{
                title: "02.1 Retroplanning (Google Sheets)",
                description:
                  "Planning interne de production synchronisé manuellement depuis Google Sheets.",
                policyNote: "Usage interne agence uniquement",
              }}
            />
            <WorkspaceSmartChip
              app="drive"
              label="Verrou [EXT] 02.1"
              status="Protégé"
              tone="locked"
              meta={{
                title: "Verrou permanent 02.1 → [EXT]",
                description:
                  "Le retroplanning n'est jamais synchronisé automatiquement vers l'espace client. Utilisez un export PDF ponctuel validé dans Drive.",
                policyNote: "R4 · Aucune synchro continue client",
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!projectId || orderedPhases.length === 0}
            onClick={() => {
              setCalibrateOpen((v) => {
                const next = !v;
                if (next && !calibratePhase && orderedPhases.length > 0) {
                  setCalibratePhase(
                    orderedPhases[Math.min(2, orderedPhases.length - 1)]
                  );
                }
                return next;
              });
            }}
            data-testid="calibrate-progress-btn"
            title="Pour un projet déjà en cours : marquer automatiquement les phases précédentes comme terminées (ou les supprimer)"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50 ${
              calibrateOpen
                ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Calibrer l&apos;avancement
          </button>

          <button
            type="button"
            disabled={!projectId}
            onClick={() => setDateToolsOpen((v) => !v)}
            className={`go-tactile inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-2xs disabled:opacity-50 ${
              dateToolsOpen
                ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            Dates rapides
          </button>

          {/* Unified Import / Export dropdown (mirrors Budget UX) */}
          <div className="relative">
            <button
              type="button"
              disabled={!projectId}
              onClick={() => setSyncMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Importer / Exporter
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {syncMenuOpen && projectId && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setSyncMenuOpen(false)}
                />
                <div className="animate-popover-in absolute right-0 z-30 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#172033]">
                  <a
                    href={`/api/projects/${projectId}/retroplanning/export-xlsx`}
                    data-testid="export-retro-xlsx-btn"
                    onClick={() => setSyncMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Télécharger en Excel (.xlsx)
                  </a>

                  <button
                    type="button"
                    disabled={exportingSheet}
                    onClick={() => {
                      setSyncMenuOpen(false);
                      void handleExportToGoogleSheet();
                    }}
                    data-testid="export-retro-gsheet-btn"
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    {exportingSheet
                      ? "Mise à jour Drive..."
                      : retroSheetId
                        ? "Envoyer vers Google Sheets (Drive)"
                        : "Créer Google Sheets dans Drive"}
                  </button>

                  {retroSheetId && (
                    <a
                      href={`https://docs.google.com/spreadsheets/d/${retroSheetId}/edit`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setSyncMenuOpen(false)}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                      Ouvrir le Google Sheet
                    </a>
                  )}

                  <div className="my-1 border-t border-slate-100 dark:border-slate-700/80" />

                  <button
                    type="button"
                    disabled={syncingSheet}
                    onClick={() => {
                      setSyncMenuOpen(false);
                      void handleSyncFromSheet();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 ${syncingSheet ? "animate-spin" : ""}`}
                    />
                    {syncingSheet
                      ? "Synchronisation..."
                      : "Importer depuis Google Sheets"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSyncMenuOpen(false);
                      setActiveTab("template");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Modèle vierge rétroplanning
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Phase Calibration Bar (for projects already underway or near completion) */}
      {calibrateOpen && orderedPhases.length > 0 && (
        <section
          data-testid="calibrate-progress-panel"
          className="space-y-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-xs dark:border-emerald-500/30 dark:bg-emerald-950/20"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">
                Projet déjà en cours ? Positionnez la phase actuelle
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                Toutes les tâches des phases antérieures seront automatiquement
                marquées « Terminé » et repliées (ou supprimées).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
              <span>Phase actuelle :</span>
              <select
                value={calibratePhase}
                onChange={(e) => setCalibratePhase(e.target.value)}
                data-testid="calibrate-phase-select"
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {orderedPhases.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
                <option value="__ALL_DONE__">
                  Projet terminé (marquer toutes les phases)
                </option>
              </select>
            </label>

            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setCalibratePriorMode("MARK_DONE")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  calibratePriorMode === "MARK_DONE"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                Marquer « Terminé »
              </button>
              <button
                type="button"
                onClick={() => setCalibratePriorMode("DELETE")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  calibratePriorMode === "DELETE"
                    ? "bg-rose-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                Supprimer
              </button>
            </div>

            <button
              type="button"
              disabled={calibrating || !calibratePhase}
              onClick={() => void handleCalibratePhase()}
              data-testid="calibrate-apply-btn"
              className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {calibrating ? "Application..." : "Appliquer"}
            </button>
          </div>
        </section>
      )}

      {/* Quick Date Tools Bar */}
      {dateToolsOpen && (
        <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 text-xs dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Dater depuis un Kick-off :
              </span>
              <input
                type="date"
                value={anchorDate}
                onChange={(e) => setAnchorDate(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={shiftingDates || tasks.length === 0}
                onClick={() =>
                  void handleDateToolAction({ anchorStartDate: anchorDate })
                }
                className="go-tactile rounded-xl bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Auto-planifier les phases
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Décaler tout :
              </span>
              <input
                type="number"
                value={shiftDays}
                onChange={(e) => setShiftDays(e.target.value)}
                className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <span className="text-slate-500 dark:text-slate-400">jours</span>
              <button
                type="button"
                disabled={shiftingDates || tasks.length === 0}
                onClick={() =>
                  void handleDateToolAction({
                    deltaDays: Number.parseInt(shiftDays, 10) || 0,
                  })
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Décaler
              </button>
              <button
                type="button"
                disabled={shiftingDates || tasks.length === 0}
                onClick={() => setConfirmClearDates(true)}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
              >
                Effacer les dates
              </button>
            </div>
          </div>

          {confirmClearDates && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
              <span>
                Confirmer l&apos;effacement de toutes les dates du rétroplanning
                ({tasks.length} tâche(s)) ?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClearDates(false)}
                  className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-200"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={shiftingDates}
                  onClick={() => {
                    setConfirmClearDates(false);
                    void handleDateToolAction({ clearDates: true });
                  }}
                  className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  Oui, effacer les dates
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Unified Underline Tabs */}
      <div
        role="tablist"
        aria-label="Vues du rétroplanning"
        className="flex items-center justify-between gap-4 overflow-x-auto border-b border-slate-200/80 dark:border-slate-800"
      >
        <div className="flex shrink-0 items-center gap-5">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "kanban"}
            onClick={() => setActiveTab("kanban")}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-3 text-xs font-semibold transition-colors ${
              activeTab === "kanban"
                ? "border-indigo-600 text-slate-900 dark:border-indigo-400 dark:text-white"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Kanban className="h-3.5 w-3.5" />
            Kanban
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "list"}
            onClick={() => setActiveTab("list")}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-3 text-xs font-semibold transition-colors ${
              activeTab === "list"
                ? "border-indigo-600 text-slate-900 dark:border-indigo-400 dark:text-white"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <ListTodo className="h-3.5 w-3.5" />
            Liste
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "timeline"}
            onClick={() => setActiveTab("timeline")}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-3 text-xs font-semibold transition-colors ${
              activeTab === "timeline"
                ? "border-indigo-600 text-slate-900 dark:border-indigo-400 dark:text-white"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <GanttChartSquare className="h-3.5 w-3.5" />
            Chronologie
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-5">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "template"}
            onClick={() => setActiveTab("template")}
            data-testid="retro-tab-template"
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-3 text-xs font-semibold transition-colors ${
              activeTab === "template"
                ? "border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
            Modèle vierge
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ai"}
            onClick={() => setActiveTab("ai")}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-3 text-xs font-semibold transition-colors ${
              activeTab === "ai"
                ? "border-indigo-600 text-slate-900 dark:border-indigo-400 dark:text-white"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
            Veille IA
            {pendingProposalsCount > 0 && (
              <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                {pendingProposalsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "history"}
            onClick={() => setActiveTab("history")}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-3 text-xs font-semibold tabular-nums transition-colors ${
              activeTab === "history"
                ? "border-indigo-600 text-slate-900 dark:border-indigo-400 dark:text-white"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Historique ({snapshots.length})
          </button>
        </div>
      </div>

      {setupRequiredMsg && (
        <div
          role="alert"
          data-testid="setup-required-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-xs text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
        >
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>{setupRequiredMsg}</span>
          </div>
          <Link
            href="/settings"
            className="rounded-xl bg-indigo-600 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-700"
          >
            Paramètres
          </Link>
        </div>
      )}

      {cpConflictMsg && (
        <div
          role="alert"
          data-testid="cp-conflict-banner"
          className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{cpConflictMsg}</span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border p-3.5 text-xs ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
              : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
          Chargement de vos tâches...
        </div>
      ) : (
        <>
          {(activeTab === "list" ||
            activeTab === "kanban" ||
            activeTab === "timeline") && (
            <GanttBoard
              key={`gantt-${projectId}-${queryOnlyMine ? "mine" : "all"}-${initialStatusFilter}`}
              viewMode={activeTab}
              tasks={tasks}
              currentUser={shellStatus?.currentUser ?? null}
              initialOnlyMine={queryOnlyMine}
              initialStatusFilter={initialStatusFilter}
              initialTaskId={queryTaskId}
              autoFocusQuickAdd={queryNew}
              onCreateTask={handleCreateTask}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onCompletePhase={handleCompletePhase}
              onDeletePhase={handleDeletePhase}
            />
          )}

          {activeTab === "ai" && (
            <VeilleProposalPanel
              key={`veille-${projectId}`}
              proposals={proposals}
              tasks={tasks}
              runningVeille={runningVeille}
              onRunVeille={handleRunVeille}
              onApplyProposal={handleApplyProposal}
              onDismissProposal={handleDismissProposal}
            />
          )}

          {activeTab === "history" && (
            <SnapshotComparator
              key={`snap-${projectId}`}
              snapshots={snapshots}
              comparison={comparison}
              creatingSnapshot={creatingSnapshot}
              comparing={comparing}
              onCreateSnapshot={handleCreateSnapshot}
              onCompareSnapshots={handleCompareSnapshots}
            />
          )}

          {activeTab === "template" && (
            <RetroTemplateEditor
              projectHasTasks={tasks.length > 0}
              applying={applyingTemplate}
              onApply={async ({ replaceExisting }) => {
                await handleApplyBlankRetroTemplate(replaceExisting);
                setActiveTab("kanban");
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
