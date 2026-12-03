"use client";

import {
  AlignLeft,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileText,
  Flag,
  Link2,
  Mail,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { TaskCreationSettingsModal } from "@/components/retroplanning/TaskCreationSettingsModal";
import { TaskDetailDrawer } from "@/components/retroplanning/TaskDetailDrawer";
import {
  DEFAULT_TASK_CREATION_SETTINGS,
  EMPTY_TASK_DETAILS,
  PRESET_TASK_LABELS,
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
  TASK_QUICK_TEMPLATES,
  type TaskChecklistItem,
  type TaskCreationSettings,
  type TaskLink,
  type TaskLinkKind,
  type TaskPriority,
  type TaskQuickTemplate,
  computeDueDateFromOffset,
  getTaskLabelClass,
  inferTaskLinkKind,
  loadTaskCreationSettings,
  normalizeTaskLinkUrl,
  parseTaskDetails,
  saveTaskCreationSettings,
  serializeTaskDetails,
} from "@/lib/retroplanning/task-details";
import {
  isTaskAssignedToUser,
  type CurrentUserIdentity,
} from "@/lib/retroplanning/task-filter";
import { getParisTodayIso } from "@/lib/shared/dates";

export interface RetroTaskView {
  id: string;
  phase: string;
  etape: string | null;
  tache: string;
  owner: string | null;
  ownerUserId?: string | null;
  startDate: string | null;
  endDate: string | null;
  status: "A_FAIRE" | "EN_COURS" | "EN_ATTENTE_CLIENT" | "TERMINE" | string;
  sheetRowIndex: number | null;
  sortOrder?: number;
  detailsJson?: string | null;
  isMilestone: boolean;
  milestoneType: string | null;
  updatedAt: string;
  version?: number;
}

const KANBAN_COLUMNS = [
  {
    id: "A_FAIRE",
    label: "À faire",
    dot: "bg-slate-400",
    headerTint: "border-t-slate-400",
  },
  {
    id: "EN_COURS",
    label: "En cours",
    dot: "bg-sky-500",
    headerTint: "border-t-sky-500",
  },
  {
    id: "EN_ATTENTE_CLIENT",
    label: "Attente client",
    dot: "bg-amber-500",
    headerTint: "border-t-amber-500",
  },
  {
    id: "TERMINE",
    label: "Terminé",
    dot: "bg-emerald-500",
    headerTint: "border-t-emerald-500",
  },
] as const;

const STATUS_LABEL: Record<string, string> = {
  A_FAIRE: "À faire",
  EN_COURS: "En cours",
  EN_ATTENTE_CLIENT: "Attente client",
  TERMINE: "Terminé",
};

const STATUS_SELECT_CLASS: Record<string, string> = {
  A_FAIRE:
    "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  EN_COURS:
    "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30",
  EN_ATTENTE_CLIENT:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  TERMINE:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
};

function isoPrefix(val: string | null | undefined): string {
  return val ? val.slice(0, 10) : "";
}

function formatShortDate(iso: string | null | undefined): string {
  const s = isoPrefix(iso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "—";
  const [y, m, d] = s.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(new Date(y, m - 1, d));
}

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function buildWeekWindows(
  tasks: RetroTaskView[]
): Array<{ label: string; startIso: string; endIso: string }> {
  const dated = tasks
    .flatMap((t) => [isoPrefix(t.startDate), isoPrefix(t.endDate)])
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();

  const anchorStr = dated[0] ?? "2026-09-01";
  const lastStr = dated[dated.length - 1] ?? anchorStr;
  const [ay, am, ad] = anchorStr.split("-").map((n) => Number.parseInt(n, 10));
  const [ly, lm, ld] = lastStr.split("-").map((n) => Number.parseInt(n, 10));
  const startMs = Date.UTC(ay, am - 1, ad);
  const endMs = Date.UTC(ly, lm - 1, ld);
  const totalWeeks = Math.max(
    6,
    Math.min(16, Math.ceil((endMs - startMs) / (7 * 86_400_000)) + 1)
  );

  const weeks: Array<{ label: string; startIso: string; endIso: string }> = [];
  for (let i = 0; i < totalWeeks; i++) {
    const ws = new Date(startMs + i * 7 * 86_400_000);
    const we = new Date(startMs + (i * 7 + 6) * 86_400_000);
    weeks.push({
      label: `S${i + 1}`,
      startIso: ws.toISOString().slice(0, 10),
      endIso: we.toISOString().slice(0, 10),
    });
  }
  return weeks;
}

export function GanttBoard({
  viewMode = "kanban",
  tasks,
  currentUser = null,
  initialOnlyMine = false,
  initialStatusFilter = "ALL",
  initialTaskId = null,
  autoFocusQuickAdd = false,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onCompletePhase,
  onDeletePhase,
}: {
  viewMode?: "list" | "kanban" | "timeline";
  tasks: RetroTaskView[];
  currentUser?: CurrentUserIdentity | null;
  initialOnlyMine?: boolean;
  initialStatusFilter?: "ALL" | "LATE" | "EN_ATTENTE_CLIENT" | "EN_COURS";
  initialTaskId?: string | null;
  autoFocusQuickAdd?: boolean;
  onCreateTask: (payload: {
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
  }) => Promise<RetroTaskView | boolean | null>;
  onUpdateTask: (payload: {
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
  }) => Promise<boolean>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onCompletePhase?: (phase: string) => Promise<void>;
  onDeletePhase?: (phase: string) => Promise<void>;
}) {
  const [settings, setSettings] = useState<TaskCreationSettings>(
    DEFAULT_TASK_CREATION_SETTINGS
  );
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [topQuickTitle, setTopQuickTitle] = useState("");
  const [topQuickDate, setTopQuickDate] = useState("");
  const [addingTopQuick, setAddingTopQuick] = useState(false);

  // Inline Trello-style composer per Kanban column (positioned at TOP of column)
  const [openKanbanComposerCol, setOpenKanbanComposerCol] = useState<
    string | null
  >(null);
  const [kanbanComposerTitle, setKanbanComposerTitle] = useState("");
  const [kanbanComposerSubmitting, setKanbanComposerSubmitting] =
    useState(false);

  // Advanced creation form state
  const [phase, setPhase] = useState("Phase 1 : Production");
  const [etape, setEtape] = useState("Général");
  const [tache, setTache] = useState("");
  const [owner, setOwner] = useState("");
  const [startDate, setStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState("");
  const [status, setStatus] = useState("A_FAIRE");
  const [isMilestone, setIsMilestone] = useState(false);
  const [milestoneType, setMilestoneType] = useState("INFLUENCE");
  const [createDescription, setCreateDescription] = useState("");
  const [createPriority, setCreatePriority] = useState<TaskPriority>("MEDIUM");
  const [createLabels, setCreateLabels] = useState<string[]>([]);
  const [createLinks, setCreateLinks] = useState<TaskLink[]>([]);
  const [newCreateLinkUrl, setNewCreateLinkUrl] = useState("");
  const [newCreateLinkLabel, setNewCreateLinkLabel] = useState("");
  const [newCreateLinkKind, setNewCreateLinkKind] =
    useState<TaskLinkKind>("DRIVE");
  const [createChecklist, setCreateChecklist] = useState<TaskChecklistItem[]>(
    []
  );
  const [newCreateCheckText, setNewCreateCheckText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Asana Filters + Inline Quick-Add + Safe Delete + Drag-and-Drop Kanban
  const topQuickInputRef = useRef<HTMLInputElement | null>(null);
  const [onlyMine, setOnlyMine] = useState(initialOnlyMine);
  const [searchQuery, setSearchQuery] = useState("");
  const [ownerFilter, setOwnerFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "LATE" | "EN_ATTENTE_CLIENT" | "EN_COURS"
  >(initialStatusFilter);
  const [hideDone, setHideDone] = useState(false);
  const [quickAddByPhase, setQuickAddByPhase] = useState<Record<string, string>>(
    {}
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [inlineDateTaskId, setInlineDateTaskId] = useState<string | null>(null);
  const [inlineStartVal, setInlineStartVal] = useState<string>("");
  const [inlineEndVal, setInlineEndVal] = useState<string>("");

  const [phaseCollapseOverrides, setPhaseCollapseOverrides] = useState<
    Record<string, boolean>
  >({});
  const [confirmDeletePhase, setConfirmDeletePhase] = useState<string | null>(
    null
  );
  const [phaseBusy, setPhaseBusy] = useState<string | null>(null);

  // Rich Task Detail Drawer state (tracked by ID so it always stays in sync with live state)
  const [activeDetailTaskId, setActiveDetailTaskId] = useState<string | null>(
    null
  );
  const [openedDeepLinkTaskId, setOpenedDeepLinkTaskId] = useState<
    string | null
  >(null);

  const todayIso = getParisTodayIso();

  // Hydrate persisted creation settings from localStorage client-side
  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      await Promise.resolve();
      if (!active) return;
      const loaded = loadTaskCreationSettings();
      setSettings(loaded);
      setStatus(loaded.defaultStatus);
      setCreatePriority(loaded.defaultPriority);
      const due = computeDueDateFromOffset(todayIso, loaded.defaultDueOffset);
      if (due) setEndDate(due);
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, [todayIso]);

  // Deep-link: open detail drawer once when ?taskId=... matches a loaded task
  if (
    initialTaskId &&
    openedDeepLinkTaskId !== initialTaskId &&
    tasks.length > 0
  ) {
    const matched = tasks.find((t) => t.id === initialTaskId);
    if (matched) {
      setOpenedDeepLinkTaskId(initialTaskId);
      setActiveDetailTaskId(matched.id);
    }
  }

  useEffect(() => {
    if (!autoFocusQuickAdd) return;
    const raf = requestAnimationFrame(() => {
      topQuickInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [autoFocusQuickAdd]);

  const activeDetailTask = useMemo(
    () =>
      activeDetailTaskId
        ? tasks.find((t) => t.id === activeDetailTaskId) ?? null
        : null,
    [activeDetailTaskId, tasks]
  );

  const existingPhases = useMemo(() => {
    const list: string[] = [];
    for (const t of tasks) {
      const p = t.phase?.trim();
      if (p && !list.includes(p)) list.push(p);
    }
    return list;
  }, [tasks]);

  const owners = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.owner?.trim()) set.add(t.owner.trim());
    }
    return Array.from(set).sort();
  }, [tasks]);

  const lateCount = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.status !== "TERMINE" &&
          Boolean(t.endDate) &&
          isoPrefix(t.endDate) < todayIso
      ).length,
    [tasks, todayIso]
  );

  const myTasksCount = useMemo(
    () =>
      currentUser
        ? tasks.filter((t) => isTaskAssignedToUser(t, currentUser)).length
        : 0,
    [tasks, currentUser]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (onlyMine && currentUser && !isTaskAssignedToUser(t, currentUser)) {
        return false;
      }
      if (hideDone && t.status === "TERMINE") return false;
      if (statusFilter === "LATE") {
        if (
          t.status === "TERMINE" ||
          !t.endDate ||
          isoPrefix(t.endDate) >= todayIso
        ) {
          return false;
        }
      } else if (statusFilter !== "ALL" && t.status !== statusFilter) {
        return false;
      }
      if (ownerFilter !== "ALL" && (t.owner?.trim() || "") !== ownerFilter) {
        return false;
      }
      if (q) {
        const details = parseTaskDetails(t.detailsJson);
        const hay =
          `${t.tache} ${t.phase} ${t.owner ?? ""} ${details.description} ${details.labels.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    tasks,
    onlyMine,
    currentUser,
    ownerFilter,
    statusFilter,
    hideDone,
    searchQuery,
    todayIso,
  ]);

  const weekWindows = useMemo(
    () => buildWeekWindows(filteredTasks),
    [filteredTasks]
  );

  const groupedByPhase = useMemo(() => {
    const groups: Array<{ phase: string; items: RetroTaskView[] }> = [];
    const idxMap = new Map<string, number>();
    for (const task of filteredTasks) {
      const key = task.phase?.trim() || "Sans section";
      let idx = idxMap.get(key);
      if (idx === undefined) {
        idx = groups.length;
        idxMap.set(key, idx);
        groups.push({ phase: key, items: [] });
      }
      groups[idx].items.push(task);
    }
    return groups;
  }, [filteredTasks]);

  function resolveDefaultPhase(): string {
    if (settings.defaultPhase && settings.defaultPhase !== "__FIRST__") {
      return settings.defaultPhase;
    }
    return groupedByPhase[0]?.phase || existingPhases[0] || "Phase 1 : Production";
  }

  function resolveDefaultAssignee(): {
    owner?: string;
    ownerUserId?: string | null;
  } {
    if (onlyMine && currentUser) {
      return { owner: currentUser.name, ownerUserId: currentUser.id };
    }
    if (ownerFilter !== "ALL") {
      return { owner: ownerFilter };
    }
    if (settings.defaultAssignee === "ME" && currentUser) {
      return { owner: currentUser.name, ownerUserId: currentUser.id };
    }
    if (
      settings.defaultAssignee &&
      settings.defaultAssignee !== "NONE" &&
      settings.defaultAssignee !== "ME"
    ) {
      return { owner: settings.defaultAssignee };
    }
    return {};
  }

  function handleSettingsChange(next: TaskCreationSettings) {
    setSettings(next);
    saveTaskCreationSettings(next);
    setStatus(next.defaultStatus);
    setCreatePriority(next.defaultPriority);
    if (next.defaultPhase !== "__FIRST__") {
      setPhase(next.defaultPhase);
    }
    setEndDate(computeDueDateFromOffset(todayIso, next.defaultDueOffset));
  }

  function applyQuickTemplate(tpl: TaskQuickTemplate) {
    setCreatePriority(tpl.priority);
    setCreateLabels([...tpl.labels]);
    setCreateDescription(tpl.description);
    setCreateChecklist(
      tpl.checklist.map((text, idx) => ({
        id: `tpl-${tpl.id}-${idx}-${Date.now().toString(36)}`,
        text,
        done: false,
      }))
    );
  }

  function addDraftLink() {
    const normalized = normalizeTaskLinkUrl(newCreateLinkUrl, newCreateLinkKind);
    if (!normalized) return;
    const label =
      newCreateLinkLabel.trim() ||
      (newCreateLinkKind === "DRIVE"
        ? "Document Drive"
        : newCreateLinkKind === "EMAIL"
          ? "Fil email"
          : normalized.replace(/^https?:\/\//i, "").slice(0, 48));
    setCreateLinks((prev) => [
      ...prev,
      {
        id: `lnk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind: newCreateLinkKind,
        label,
        url: normalized,
      },
    ]);
    setNewCreateLinkUrl("");
    setNewCreateLinkLabel("");
  }

  function addDraftCheckItem() {
    const text = newCreateCheckText.trim();
    if (!text) return;
    setCreateChecklist((prev) => [
      ...prev,
      {
        id: `chk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        text,
        done: false,
      },
    ]);
    setNewCreateCheckText("");
  }

  function openTaskDrawer(task: RetroTaskView) {
    setActiveDetailTaskId(task.id);
  }

  function openAdvancedCreateForm() {
    if (!showCreateForm) {
      setPhase(resolveDefaultPhase());
      setStatus(settings.defaultStatus);
      setCreatePriority(settings.defaultPriority);
      const assignee = resolveDefaultAssignee();
      setOwner(assignee.owner ?? "");
      setEndDate(computeDueDateFromOffset(todayIso, settings.defaultDueOffset));
    }
    setShowCreateForm((v) => !v);
  }

  function isPhaseCollapsed(phaseName: string, isAllDone: boolean): boolean {
    if (phaseName in phaseCollapseOverrides) {
      return phaseCollapseOverrides[phaseName];
    }
    return isAllDone;
  }

  function togglePhase(phaseName: string, currentlyCollapsed: boolean) {
    setPhaseCollapseOverrides((prev) => ({
      ...prev,
      [phaseName]: !currentlyCollapsed,
    }));
  }

  async function handleQuickStatus(task: RetroTaskView, nextStatus: string) {
    if (task.status === nextStatus) return;
    await onUpdateTask({
      id: task.id,
      status: nextStatus,
    });
  }

  async function handleQuickAddInPhase(phaseName: string) {
    const title = (quickAddByPhase[phaseName] ?? "").trim();
    if (!title) return;
    setSubmitting(true);
    try {
      const assignee = resolveDefaultAssignee();
      const due = computeDueDateFromOffset(todayIso, settings.defaultDueOffset);
      const created = await onCreateTask({
        phase: phaseName,
        etape: "Général",
        tache: title,
        owner: assignee.owner,
        ownerUserId: assignee.ownerUserId,
        endDate: due || undefined,
        status: settings.defaultStatus,
        isMilestone: false,
        detailsJson: serializeTaskDetails({
          ...EMPTY_TASK_DETAILS,
          priority: settings.defaultPriority,
        }),
        insertPosition: settings.insertPosition,
      });
      if (created) {
        setQuickAddByPhase((prev) => ({ ...prev, [phaseName]: "" }));
        if (
          settings.afterCreateBehavior === "OPEN_DETAIL" &&
          typeof created === "object"
        ) {
          setActiveDetailTaskId(created.id);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleKanbanColumnAdd(colStatus: string) {
    const title = kanbanComposerTitle.trim();
    if (!title) return;
    setKanbanComposerSubmitting(true);
    try {
      const assignee = resolveDefaultAssignee();
      const due = computeDueDateFromOffset(todayIso, settings.defaultDueOffset);
      const created = await onCreateTask({
        phase: resolveDefaultPhase(),
        etape: "Général",
        tache: title,
        owner: assignee.owner,
        ownerUserId: assignee.ownerUserId,
        startDate: todayIso,
        endDate: due || undefined,
        status: colStatus,
        isMilestone: false,
        milestoneType: null,
        detailsJson: serializeTaskDetails({
          ...EMPTY_TASK_DETAILS,
          priority: settings.defaultPriority,
        }),
        insertPosition: settings.insertPosition,
      });
      if (created) {
        setKanbanComposerTitle("");
        if (
          settings.afterCreateBehavior === "OPEN_DETAIL" &&
          typeof created === "object"
        ) {
          setOpenKanbanComposerCol(null);
          setActiveDetailTaskId(created.id);
        } else if (settings.afterCreateBehavior === "CLOSE") {
          setOpenKanbanComposerCol(null);
        }
      }
    } finally {
      setKanbanComposerSubmitting(false);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tache.trim()) return;
    setSubmitting(true);
    try {
      const detailsJson = serializeTaskDetails({
        description: createDescription.trim(),
        priority: createPriority,
        labels: createLabels,
        links: createLinks,
        checklist: createChecklist,
      });
      const created = await onCreateTask({
        phase: phase.trim() || resolveDefaultPhase(),
        etape: etape.trim() || "Général",
        tache: tache.trim(),
        owner: owner.trim() || undefined,
        startDate: settings.visibleFields.dates ? startDate || undefined : undefined,
        endDate: settings.visibleFields.dates ? endDate || undefined : undefined,
        status,
        isMilestone: settings.visibleFields.milestone ? isMilestone : false,
        milestoneType:
          settings.visibleFields.milestone && isMilestone
            ? milestoneType
            : null,
        detailsJson,
        insertPosition: settings.insertPosition,
      });
      if (created) {
        setTache("");
        setCreateDescription("");
        setCreateLabels([]);
        setCreateLinks([]);
        setCreateChecklist([]);
        setIsMilestone(false);
        if (settings.afterCreateBehavior === "OPEN_DETAIL") {
          setShowCreateForm(false);
          if (typeof created === "object") {
            setActiveDetailTaskId(created.id);
          }
        } else if (settings.afterCreateBehavior === "CLOSE") {
          setShowCreateForm(false);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTopQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    const title = topQuickTitle.trim();
    if (!title) return;
    setAddingTopQuick(true);
    try {
      const assignee = resolveDefaultAssignee();
      const due =
        topQuickDate ||
        computeDueDateFromOffset(todayIso, settings.defaultDueOffset);
      const created = await onCreateTask({
        phase: resolveDefaultPhase(),
        etape: "Général",
        tache: title,
        owner: assignee.owner,
        ownerUserId: assignee.ownerUserId,
        startDate: todayIso,
        endDate: due || undefined,
        status: settings.defaultStatus,
        isMilestone: false,
        milestoneType: null,
        detailsJson: serializeTaskDetails({
          ...EMPTY_TASK_DETAILS,
          priority: settings.defaultPriority,
        }),
        insertPosition: settings.insertPosition,
      });
      if (created) {
        setTopQuickTitle("");
        setTopQuickDate("");
        if (
          settings.afterCreateBehavior === "OPEN_DETAIL" &&
          typeof created === "object"
        ) {
          setActiveDetailTaskId(created.id);
        }
      }
    } finally {
      setAddingTopQuick(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-[#111827]">
      {/* 1-Line Instant Task Bar (Asana / Trello / Notion inspired) */}
      <form
        onSubmit={(e) => void handleTopQuickAdd(e)}
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-2 transition-colors focus-within:border-indigo-400 focus-within:bg-white dark:border-slate-700/80 dark:bg-slate-800/50 dark:focus-within:bg-slate-900"
      >
        <Plus className="ml-2 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
        <input
          ref={topQuickInputRef}
          type="text"
          value={topQuickTitle}
          onChange={(e) => setTopQuickTitle(e.target.value)}
          placeholder={
            settings.insertPosition === "TOP"
              ? "Ajouter une tâche en haut de « À faire »… (Entrée)"
              : "Ajouter une tâche rapidement… (appuyez sur Entrée)"
          }
          className="min-w-[180px] flex-1 bg-transparent px-1 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
        />
        <input
          type="date"
          aria-label="Échéance rapide"
          value={topQuickDate}
          onChange={(e) => setTopQuickDate(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        />
        <button
          type="submit"
          disabled={addingTopQuick || !topQuickTitle.trim()}
          className="go-tactile inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          {addingTopQuick ? "Ajout..." : "Ajouter"}
        </button>
        <button
          type="button"
          onClick={openAdvancedCreateForm}
          className="go-tactile rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {showCreateForm ? "Masquer options" : "Options avancées"}
        </button>
        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          title="Personnaliser la création de tâche (valeurs par défaut, position haut/bas, champs visibles)"
          data-testid="task-creation-settings-btn"
          className="go-tactile inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Personnaliser</span>
        </button>
      </form>

      {/* Slim, Uncluttered Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {currentUser && (
            <button
              type="button"
              data-testid="filter-my-tasks-btn"
              onClick={() => setOnlyMine((v) => !v)}
              title={
                onlyMine
                  ? "Afficher toutes les tâches du projet"
                  : `Filtrer uniquement les tâches assignées à ${currentUser.name}`
              }
              className={`go-tactile inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                onlyMine
                  ? "bg-indigo-600 text-white shadow-2xs ring-1 ring-indigo-500 dark:bg-indigo-500"
                  : "border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Mes tâches
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                  onlyMine
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                }`}
              >
                {myTasksCount}
              </span>
            </button>
          )}

          {(
            [
              { id: "ALL", label: "Toutes" },
              { id: "LATE", label: `En retard (${lateCount})` },
              { id: "EN_COURS", label: "En cours" },
              { id: "EN_ATTENTE_CLIENT", label: "Attente client" },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === st.id
                  ? st.id === "LATE"
                    ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:ring-rose-500/30"
                    : st.id === "EN_ATTENTE_CLIENT"
                      ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-500/30"
                      : st.id === "EN_COURS"
                        ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:ring-sky-500/30"
                        : "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrer…"
              className="w-40 rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pr-6 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Effacer la recherche"
                onClick={() => setSearchQuery("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {owners.length > 0 && (
            <div className="relative flex items-center">
              <User className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <select
                aria-label="Filtrer par responsable"
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs font-medium text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="ALL">Toute l&apos;équipe</option>
                {owners.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <input
              type="checkbox"
              checked={hideDone}
              onChange={(e) => setHideDone(e.target.checked)}
              className="h-3.5 w-3.5 accent-emerald-600"
            />
            Masquer terminées
          </label>
        </div>
      </div>

      {/* Create Task Drawer (Customizable Trello / Asana / Notion form) */}
      {showCreateForm && (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          className="mb-5 space-y-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700 dark:bg-slate-800/60"
        >
          {/* Templates bar + Customize link */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-slate-700/80">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                Modèles :
              </span>
              {TASK_QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyQuickTemplate(tpl)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-400 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300"
                >
                  {tpl.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <SlidersHorizontal className="h-3 w-3" />
              Personnaliser ce formulaire
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Nom de la tâche *
              </label>
              <input
                type="text"
                required
                placeholder="ex : Validation du Key Art"
                value={tache}
                onChange={(e) => setTache(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Section / Phase
              </label>
              <input
                type="text"
                list="go-create-phases-list"
                required
                value={phase}
                onChange={(e) => setPhase(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <datalist id="go-create-phases-list">
                {existingPhases.map((ph) => (
                  <option key={ph} value={ph} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Colonne / Statut
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="A_FAIRE">À faire</option>
                <option value="EN_COURS">En cours</option>
                <option value="EN_ATTENTE_CLIENT">Attente client</option>
                <option value="TERMINE">Terminé</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Responsable
              </label>
              <input
                type="text"
                placeholder="ex : Hugo, Paul..."
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Étape
              </label>
              <input
                type="text"
                required
                value={etape}
                onChange={(e) => setEtape(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            {settings.visibleFields.dates && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Début
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Échéance
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </>
            )}
          </div>

          {settings.visibleFields.priorityAndLabels && (
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Priorité :
                </span>
                {TASK_PRIORITIES.map((p) => {
                  const meta = TASK_PRIORITY_META[p];
                  const active = createPriority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCreatePriority(p)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? `${meta.badgeClass} ring-1 ring-current`
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Étiquettes :
                </span>
                {PRESET_TASK_LABELS.map((preset) => {
                  const active = createLabels.includes(preset.name);
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() =>
                        setCreateLabels((prev) =>
                          active
                            ? prev.filter((l) => l !== preset.name)
                            : [...prev, preset.name]
                        )
                      }
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                        active
                          ? `${preset.colorClass} ring-1 ring-current`
                          : "border border-slate-200 bg-white text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {settings.visibleFields.description && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Description / contexte
              </label>
              <textarea
                rows={2}
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder="Détails, consignes, lien vers brief ou contexte de la tâche..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          )}

          {(settings.visibleFields.links || settings.visibleFields.checklist) && (
            <div className="grid gap-3 md:grid-cols-2">
              {settings.visibleFields.links && (
                <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white/80 p-3 dark:border-slate-700/80 dark:bg-slate-900/60">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    <Link2 className="h-3.5 w-3.5 text-indigo-500" />
                    Liens (Documents Drive, Mails, URLs)
                  </span>
                  {createLinks.length > 0 && (
                    <div className="space-y-1">
                      {createLinks.map((lnk) => (
                        <div
                          key={lnk.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1 text-[11px] dark:bg-slate-800"
                        >
                          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                            {lnk.kind === "DRIVE"
                              ? "📄"
                              : lnk.kind === "EMAIL"
                                ? "✉️"
                                : "🔗"}{" "}
                            {lnk.label}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCreateLinks((prev) =>
                                prev.filter((item) => item.id !== lnk.id)
                              )
                            }
                            aria-label="Retirer ce lien"
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <select
                      value={newCreateLinkKind}
                      onChange={(e) =>
                        setNewCreateLinkKind(e.target.value as TaskLinkKind)
                      }
                      aria-label="Type de lien"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <option value="DRIVE">Document</option>
                      <option value="EMAIL">Mail</option>
                      <option value="URL">Lien web</option>
                    </select>
                    <input
                      type="text"
                      value={newCreateLinkUrl}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewCreateLinkUrl(val);
                        if (val.length > 8) {
                          setNewCreateLinkKind(inferTaskLinkKind(val));
                        }
                      }}
                      placeholder="Coller URL Drive, Gmail ou web..."
                      className="min-w-[140px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={newCreateLinkLabel}
                      onChange={(e) => setNewCreateLinkLabel(e.target.value)}
                      placeholder="Libellé (optionnel)"
                      className="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={addDraftLink}
                      disabled={!newCreateLinkUrl.trim()}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                    >
                      + Lien
                    </button>
                  </div>
                </div>
              )}

              {settings.visibleFields.checklist && (
                <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white/80 p-3 dark:border-slate-700/80 dark:bg-slate-900/60">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    <CheckSquare className="h-3.5 w-3.5 text-emerald-500" />
                    Sous-tâches / Checklist ({createChecklist.length})
                  </span>
                  {createChecklist.length > 0 && (
                    <div className="space-y-1">
                      {createChecklist.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1 text-[11px] dark:bg-slate-800"
                        >
                          <span className="truncate text-slate-700 dark:text-slate-200">
                            • {item.text}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCreateChecklist((prev) =>
                                prev.filter((c) => c.id !== item.id)
                              )
                            }
                            aria-label="Retirer cette sous-tâche"
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCreateCheckText}
                      onChange={(e) => setNewCreateCheckText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addDraftCheckItem();
                        }
                      }}
                      placeholder="Ajouter une étape à cocher..."
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={addDraftCheckItem}
                      disabled={!newCreateCheckText.trim()}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                    >
                      + Étape
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {settings.visibleFields.milestone ? (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={isMilestone}
                  onChange={(e) => setIsMilestone(e.target.checked)}
                  className="accent-indigo-600"
                />
                Jalon clé (Agenda)
                {isMilestone && (
                  <select
                    value={milestoneType}
                    onChange={(e) => setMilestoneType(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <option value="INFLUENCE">Influence</option>
                    <option value="LANCEMENT_MAP">Lancement</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="CUSTOM">Autre</option>
                  </select>
                )}
              </label>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                Fermer
              </button>
              <button
                type="submit"
                disabled={submitting || !tache.trim()}
                className="go-tactile rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting ? "Ajout..." : "Créer la tâche"}
              </button>
            </div>
          </div>
        </form>
      )}

      {tasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-10 text-center dark:border-slate-700 dark:bg-slate-800/30">
          <Calendar className="mx-auto h-9 w-9 text-slate-400 dark:text-slate-500" />
          <p className="mt-2.5 text-sm font-semibold text-slate-800 dark:text-white">
            Aucune tâche pour le moment
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Créez votre première tâche ou importez votre Google Sheet de
            rétroplanning.
          </p>
          <button
            type="button"
            onClick={openAdvancedCreateForm}
            className="go-tactile mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Créer la première tâche
          </button>
        </div>
      ) : onlyMine && filteredTasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-10 text-center dark:border-slate-700 dark:bg-slate-800/30">
          <UserCheck className="mx-auto h-8 w-8 text-indigo-400 dark:text-indigo-500" />
          <p className="mt-2.5 text-sm font-semibold text-slate-800 dark:text-white">
            Aucune tâche ne vous est assignée sur ce projet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ajoutez une tâche dans la barre ci-dessus (elle vous sera assignée
            automatiquement) ou affichez toutes les tâches du projet.
          </p>
          <button
            type="button"
            onClick={() => setOnlyMine(false)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Afficher toutes les tâches
          </button>
        </div>
      ) : viewMode === "kanban" ? (
        /* TRELLO / ASANA KANBAN VIEW (Default view · Top inline composer · Click card for rich drawer) */
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {KANBAN_COLUMNS.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.id);
            const isDropTarget = dragOverCol === col.id;
            const isComposerOpen = openKanbanComposerCol === col.id;

            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setDragOverCol((cur) => (cur === col.id ? cur : col.id));
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    return;
                  }
                  setDragOverCol((cur) => (cur === col.id ? null : cur));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const droppedId =
                    e.dataTransfer.getData("text/plain") || draggingTaskId;
                  setDraggingTaskId(null);
                  if (!droppedId) return;
                  const dragged = tasks.find((t) => t.id === droppedId);
                  if (dragged && dragged.status !== col.id) {
                    void handleQuickStatus(dragged, col.id);
                  }
                }}
                className={`flex min-h-[340px] flex-col rounded-2xl border border-t-2 bg-slate-50/70 p-3 transition-colors dark:bg-slate-900/50 ${col.headerTint} ${
                  isDropTarget
                    ? "border-indigo-400 bg-indigo-50/50 ring-2 ring-indigo-400/40 dark:border-indigo-400 dark:bg-indigo-500/15 dark:ring-indigo-400/35"
                    : "border-slate-200/80 dark:border-slate-800"
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${col.dot}`} />
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {col.label}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenKanbanComposerCol((cur) =>
                          cur === col.id ? null : col.id
                        );
                        setKanbanComposerTitle("");
                      }}
                      title={`Ajouter une tâche dans « ${col.label} »`}
                      aria-label={`Ajouter dans ${col.label}`}
                      className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                      {colTasks.length}
                    </span>
                  </div>
                </div>

                {/* Inline Top-of-Column Composer (prominent on À faire) */}
                {isComposerOpen ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleKanbanColumnAdd(col.id);
                    }}
                    className="mb-2.5 space-y-2 rounded-xl border border-indigo-300 bg-white p-2.5 shadow-xs dark:border-indigo-500/40 dark:bg-[#111827]"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={kanbanComposerTitle}
                      onChange={(e) => setKanbanComposerTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setOpenKanbanComposerCol(null);
                          setKanbanComposerTitle("");
                        }
                      }}
                      placeholder={`Nouvelle tâche dans « ${col.label} »…`}
                      className="w-full bg-transparent text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenKanbanComposerCol(null);
                          setKanbanComposerTitle("");
                        }}
                        className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={
                          kanbanComposerSubmitting || !kanbanComposerTitle.trim()
                        }
                        className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                      >
                        {kanbanComposerSubmitting ? "Ajout..." : "Ajouter"}
                      </button>
                    </div>
                  </form>
                ) : col.id === "A_FAIRE" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenKanbanComposerCol(col.id);
                      setKanbanComposerTitle("");
                    }}
                    className="mb-2.5 flex w-full items-center gap-1.5 rounded-xl border border-dashed border-slate-300/90 bg-white/60 px-3 py-2 text-xs font-medium text-slate-500 transition-colors hover:border-indigo-400 hover:bg-white hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800/30 dark:text-slate-400 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter une tâche en haut
                  </button>
                ) : null}

                <div className="flex-1 space-y-2.5">
                  {colTasks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200/80 px-3 py-6 text-center text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
                      Glisser une tâche ici
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const isDone = task.status === "TERMINE";
                      const isLate =
                        !isDone &&
                        Boolean(task.endDate) &&
                        isoPrefix(task.endDate) < todayIso;
                      const details = parseTaskDetails(task.detailsJson);
                      const hasDescription = details.description.trim().length > 0;
                      const linksCount = details.links.length;
                      const hasMailLink = details.links.some(
                        (l) => l.kind === "EMAIL"
                      );
                      const hasDriveLink = details.links.some(
                        (l) => l.kind === "DRIVE"
                      );
                      const checkTotal = details.checklist.length;
                      const checkDone = details.checklist.filter(
                        (c) => c.done
                      ).length;
                      const showPriority =
                        details.priority === "HIGH" ||
                        details.priority === "URGENT";
                      const prioMeta = TASK_PRIORITY_META[details.priority];

                      return (
                        <div
                          key={task.id}
                          draggable
                          onClick={() => openTaskDrawer(task)}
                          onDragStart={(e) => {
                            e.dataTransfer.setData("text/plain", task.id);
                            e.dataTransfer.effectAllowed = "move";
                            setDraggingTaskId(task.id);
                          }}
                          onDragEnd={() => {
                            setDraggingTaskId(null);
                            setDragOverCol(null);
                          }}
                          className={`cursor-pointer rounded-xl border bg-white p-3.5 shadow-2xs transition-colors duration-150 hover:border-indigo-300 dark:bg-[#111827] dark:hover:border-indigo-500/60 ${
                            isLate
                              ? "border-slate-200/90 border-l-[3px] border-l-rose-500 dark:border-slate-700/80 dark:border-l-rose-400"
                              : "border-slate-200/80 dark:border-slate-700/80"
                          } ${draggingTaskId === task.id ? "opacity-50" : ""}`}
                        >
                          {/* Priority + Labels row */}
                          {(showPriority || details.labels.length > 0) && (
                            <div className="mb-2 flex flex-wrap items-center gap-1">
                              {showPriority && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${prioMeta.badgeClass}`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${prioMeta.dotClass}`}
                                  />
                                  {prioMeta.shortLabel}
                                </span>
                              )}
                              {details.labels.slice(0, 3).map((lbl) => (
                                <span
                                  key={lbl}
                                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${getTaskLabelClass(lbl)}`}
                                >
                                  {lbl}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleQuickStatus(
                                    task,
                                    isDone ? "EN_COURS" : "TERMINE"
                                  );
                                }}
                                aria-label={
                                  isDone
                                    ? `Réouvrir ${task.tache}`
                                    : `Terminer ${task.tache}`
                                }
                                className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                                  isDone
                                    ? "border-emerald-500 bg-emerald-500 text-white"
                                    : "border-slate-300 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500 dark:border-slate-600 dark:bg-slate-900"
                                }`}
                              >
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </button>
                              <p
                                className={`text-xs font-semibold leading-snug ${
                                  isDone
                                    ? "text-slate-400 line-through dark:text-slate-500"
                                    : "text-slate-900 dark:text-white"
                                }`}
                              >
                                {task.tache}
                              </p>
                            </div>
                          </div>

                          <p className="mt-1 pl-6 text-[11px] text-slate-500 dark:text-slate-400">
                            {task.phase}
                          </p>

                          {/* Rich metadata indicators (Description · Links · Checklist) */}
                          {(hasDescription || linksCount > 0 || checkTotal > 0) && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 pl-6 text-[11px] text-slate-500 dark:text-slate-400">
                              {hasDescription && (
                                <span
                                  title="Cette tâche contient une description"
                                  className="inline-flex items-center gap-1"
                                >
                                  <AlignLeft className="h-3 w-3" />
                                </span>
                              )}
                              {linksCount > 0 && (
                                <span
                                  title={details.links
                                    .map((l) => l.label)
                                    .join(" • ")}
                                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                >
                                  {hasMailLink ? (
                                    <Mail className="h-3 w-3 text-rose-500" />
                                  ) : hasDriveLink ? (
                                    <FileText className="h-3 w-3 text-sky-500" />
                                  ) : (
                                    <Link2 className="h-3 w-3 text-indigo-500" />
                                  )}
                                  {linksCount}
                                </span>
                              )}
                              {checkTotal > 0 && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                                    checkDone === checkTotal
                                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  }`}
                                >
                                  <CheckSquare className="h-3 w-3" />
                                  {checkDone}/{checkTotal}
                                </span>
                              )}
                            </div>
                          )}

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            <div className="flex items-center gap-1.5">
                              {task.owner && (
                                <span
                                  title={task.owner}
                                  className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
                                >
                                  {initials(task.owner)}
                                </span>
                              )}
                              <span
                                className={`text-[11px] tabular-nums ${
                                  isLate
                                    ? "font-semibold text-rose-600 dark:text-rose-400"
                                    : "text-slate-500 dark:text-slate-400"
                                }`}
                              >
                                {formatShortDate(task.endDate ?? task.startDate)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {task.isMilestone && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 ring-1 ring-violet-600/20 dark:bg-violet-500/15 dark:text-violet-300">
                                  <Flag className="h-2.5 w-2.5" />
                                  Jalon
                                </span>
                              )}
                              <select
                                aria-label={`Déplacer ${task.tache}`}
                                value={task.status}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  void handleQuickStatus(task, e.target.value);
                                }}
                                className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                {KANBAN_COLUMNS.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === "list" ? (
        /* ASANA LIST VIEW (with inline quick-add per phase, inline due date, safe delete) */
        <div className="space-y-5">
          {groupedByPhase.map((group) => {
            const groupDone = group.items.filter(
              (t) => t.status === "TERMINE"
            ).length;
            const groupPct =
              group.items.length > 0
                ? Math.round((groupDone / group.items.length) * 100)
                : 0;
            const isAllDone = group.items.length > 0 && groupPct === 100;
            const collapsed = isPhaseCollapsed(group.phase, isAllDone);
            const busy = phaseBusy === group.phase;

            return (
              <div key={group.phase}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => togglePhase(group.phase, collapsed)}
                    className="flex items-center gap-1.5 text-sm font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                  >
                    {collapsed ? (
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                    <span className={isAllDone ? "text-slate-500 dark:text-slate-400" : ""}>
                      {group.phase}
                    </span>
                    <span
                      className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        isAllDone
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                      }`}
                    >
                      {groupDone}/{group.items.length}
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {onCompletePhase && !isAllDone && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setPhaseBusy(group.phase);
                          try {
                            await onCompletePhase(group.phase);
                            setPhaseCollapseOverrides((prev) => {
                              const next = { ...prev };
                              delete next[group.phase];
                              return next;
                            });
                          } finally {
                            setPhaseBusy(null);
                          }
                        }}
                        title="Marquer toutes les tâches de cette phase comme terminées et la replier"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                      >
                        <Check className="h-3 w-3" />
                        Terminer la phase
                      </button>
                    )}

                    {onDeletePhase &&
                      (confirmDeletePhase === group.phase ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                          Supprimer ?
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setPhaseBusy(group.phase);
                              try {
                                await onDeletePhase(group.phase);
                                setConfirmDeletePhase(null);
                              } finally {
                                setPhaseBusy(null);
                              }
                            }}
                            className="rounded bg-rose-600 px-1.5 py-0.5 text-[11px] font-bold text-white hover:bg-rose-700"
                          >
                            Oui
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePhase(null)}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            Non
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeletePhase(group.phase)}
                          aria-label={`Supprimer la phase ${group.phase}`}
                          title="Supprimer toutes les tâches de cette phase"
                          className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ))}

                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        style={{ width: `${groupPct}%` }}
                        className={`h-full rounded-full transition-[width] duration-300 ease-out-quint ${
                          groupPct === 100
                            ? "bg-emerald-500"
                            : "bg-indigo-600 dark:bg-indigo-400"
                        }`}
                      />
                    </div>
                    <span className="w-8 text-right font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {groupPct}%
                    </span>
                  </div>
                </div>

                {!collapsed && (
                  <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white dark:divide-slate-800/80 dark:border-slate-800 dark:bg-[#111827]">
                    {group.items.map((task) => {
                      const isDone = task.status === "TERMINE";
                      const isLate =
                        !isDone &&
                        Boolean(task.endDate) &&
                        isoPrefix(task.endDate) < todayIso;
                      const selectStyle =
                        STATUS_SELECT_CLASS[task.status] ??
                        STATUS_SELECT_CLASS.A_FAIRE;
                      const listDetails = parseTaskDetails(task.detailsJson);
                      const listLinksCount = listDetails.links.length;
                      const listCheckTotal = listDetails.checklist.length;
                      const listCheckDone = listDetails.checklist.filter(
                        (c) => c.done
                      ).length;

                      return (
                        <div
                          key={task.id}
                          data-testid={`retro-task-${task.id}`}
                          data-task-id={task.id}
                          className="group flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/40"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                void handleQuickStatus(
                                  task,
                                  isDone ? "EN_COURS" : "TERMINE"
                                )
                              }
                              aria-label={
                                isDone
                                  ? `Marquer ${task.tache} non terminée`
                                  : `Terminer ${task.tache}`
                              }
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                                isDone
                                  ? "border-emerald-500 bg-emerald-500 text-white"
                                  : "border-slate-300 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500 dark:border-slate-600 dark:bg-slate-900"
                              }`}
                            >
                              <Check className="h-3 w-3 stroke-[3]" />
                            </button>

                            <button
                              type="button"
                              onClick={() => openTaskDrawer(task)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`text-[14px] font-medium leading-snug ${
                                    isDone
                                      ? "text-slate-400 line-through dark:text-slate-500"
                                      : "text-slate-900 group-hover:text-sky-700 dark:text-slate-100 dark:group-hover:text-sky-300"
                                  }`}
                                >
                                  {task.tache}
                                </span>
                                {(listDetails.priority === "HIGH" ||
                                  listDetails.priority === "URGENT") && (
                                  <span
                                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${TASK_PRIORITY_META[listDetails.priority].badgeClass}`}
                                  >
                                    {TASK_PRIORITY_META[listDetails.priority].shortLabel}
                                  </span>
                                )}
                                {listDetails.labels.slice(0, 2).map((lbl) => (
                                  <span
                                    key={lbl}
                                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${getTaskLabelClass(lbl)}`}
                                  >
                                    {lbl}
                                  </span>
                                ))}
                                {listDetails.description.trim() && (
                                  <AlignLeft className="h-3 w-3 text-slate-400" />
                                )}
                                {listLinksCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    <Link2 className="h-2.5 w-2.5 text-indigo-500" />
                                    {listLinksCount}
                                  </span>
                                )}
                                {listCheckTotal > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    <CheckSquare className="h-2.5 w-2.5" />
                                    {listCheckDone}/{listCheckTotal}
                                  </span>
                                )}
                                {task.isMilestone && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 ring-1 ring-violet-600/20 dark:bg-violet-500/15 dark:text-violet-300">
                                    <Flag className="h-2.5 w-2.5" />
                                    Jalon
                                  </span>
                                )}
                                {isLate && (
                                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                                    Retard
                                  </span>
                                )}
                              </div>
                              {task.etape && (
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  {task.etape}
                                </p>
                              )}
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            {task.owner && (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pr-2.5 pl-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-100 text-[11px] font-bold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                                  {initials(task.owner)}
                                </span>
                                {task.owner}
                              </span>
                            )}

                            {/* Inline Start & End Date Editor */}
                            {inlineDateTaskId === task.id ? (
                              <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-sky-400 bg-sky-50/60 px-2 py-1 dark:border-sky-500/50 dark:bg-sky-950/40">
                                <input
                                  type="date"
                                  aria-label="Date de début"
                                  value={inlineStartVal}
                                  onChange={(e) => setInlineStartVal(e.target.value)}
                                  className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                />
                                <span className="text-[11px] text-slate-400">→</span>
                                <input
                                  type="date"
                                  aria-label="Date de fin"
                                  value={inlineEndVal}
                                  onChange={(e) => setInlineEndVal(e.target.value)}
                                  className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineDateTaskId(null);
                                    void onUpdateTask({
                                      id: task.id,
                                      startDate: inlineStartVal || null,
                                      endDate: inlineEndVal || null,
                                      expectedUpdatedAt: task.updatedAt,
                                    });
                                  }}
                                  className="rounded-lg bg-sky-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-sky-700"
                                >
                                  OK
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInlineDateTaskId(null)}
                                  className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                                  aria-label="Annuler"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                title="Cliquer pour définir ou modifier les dates (début & fin)"
                                onClick={() => {
                                  setInlineStartVal(isoPrefix(task.startDate));
                                  setInlineEndVal(isoPrefix(task.endDate));
                                  setInlineDateTaskId(task.id);
                                }}
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                                  isLate
                                    ? "bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300"
                                    : !task.startDate && !task.endDate
                                      ? "border border-dashed border-slate-300 text-slate-400 hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:text-slate-500"
                                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                }`}
                              >
                                <Calendar className="h-3 w-3 opacity-70" />
                                {task.startDate && task.endDate
                                  ? `${formatShortDate(task.startDate)} → ${formatShortDate(task.endDate)}`
                                  : task.endDate || task.startDate
                                    ? formatShortDate(task.endDate ?? task.startDate)
                                    : "Définir dates"}
                              </button>
                            )}

                            <select
                              aria-label={`Statut de ${task.tache}`}
                              value={task.status}
                              onChange={(e) =>
                                void handleQuickStatus(task, e.target.value)
                              }
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold focus:outline-none ${selectStyle}`}
                            >
                              <option value="A_FAIRE">À faire</option>
                              <option value="EN_COURS">En cours</option>
                              <option value="EN_ATTENTE_CLIENT">
                                Attente client
                              </option>
                              <option value="TERMINE">Terminé</option>
                            </select>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openTaskDrawer(task)}
                                aria-label={`Détails de ${task.tache}`}
                                title="Ouvrir la fiche complète de la tâche"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              {confirmDeleteId === task.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      void onDeleteTask(task.id);
                                    }}
                                    className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                                  >
                                    Confirmer
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded-lg px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-700"
                                  >
                                    Annuler
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(task.id)}
                                  aria-label={`Supprimer ${task.tache}`}
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Asana-style Inline Quick-Add Row per Phase */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleQuickAddInPhase(group.phase);
                      }}
                      className="flex items-center gap-3 bg-slate-50/40 px-4 py-2 dark:bg-slate-800/30"
                    >
                      <Plus className="h-4 w-4 shrink-0 text-slate-400" />
                      <input
                        type="text"
                        value={quickAddByPhase[group.phase] ?? ""}
                        onChange={(e) =>
                          setQuickAddByPhase((prev) => ({
                            ...prev,
                            [group.phase]: e.target.value,
                          }))
                        }
                        placeholder="Ajouter une tâche rapide et appuyer sur Entrée..."
                        className="flex-1 bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-200"
                      />
                      {(quickAddByPhase[group.phase] ?? "").trim() && (
                        <button
                          type="submit"
                          disabled={submitting}
                          className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Ajouter
                        </button>
                      )}
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* ASANA TIMELINE / GANTT VIEW */
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <th className="px-3.5 py-2.5 font-semibold">Tâche</th>
                <th className="px-3 py-2.5 font-semibold">Dates</th>
                <th className="px-3 py-2.5 font-semibold">Statut</th>
                {weekWindows.map((w) => {
                  const isCurrentWeek =
                    todayIso >= w.startIso && todayIso <= w.endIso;
                  return (
                    <th
                      key={w.label}
                      className={`min-w-[68px] border-l border-slate-200/70 px-1.5 py-2 text-center font-mono text-[11px] font-semibold tabular-nums dark:border-slate-800 ${
                        isCurrentWeek
                          ? "bg-indigo-50/80 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                      title={`${w.startIso} → ${w.endIso}`}
                    >
                      <div>
                        {w.label}
                        {isCurrentWeek ? " · Auj." : ""}
                      </div>
                      <div className="font-sans text-[11px] font-normal opacity-80">
                        {formatShortDate(w.startIso)}
                      </div>
                    </th>
                  );
                })}
                <th className="px-3 py-2.5 text-right font-semibold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/80 dark:bg-[#111827]">
              {filteredTasks.map((task) => {
                const tStart = isoPrefix(task.startDate);
                const tEnd = isoPrefix(task.endDate) || tStart;
                const badgeClass =
                  STATUS_SELECT_CLASS[task.status] ??
                  STATUS_SELECT_CLASS.A_FAIRE;
                const statusLabel = STATUS_LABEL[task.status] ?? task.status;

                return (
                  <tr
                    key={task.id}
                    data-testid={`retro-task-${task.id}`}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3.5 py-2.5">
                      <p className="font-medium text-slate-800 dark:text-slate-100">
                        {task.tache}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {task.phase}
                        {task.owner ? ` · ${task.owner}` : ""}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {formatShortDate(tStart)} → {formatShortDate(tEnd)}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                      >
                        {statusLabel}
                      </span>
                    </td>
                    {weekWindows.map((w) => {
                      const active =
                        Boolean(tStart) &&
                        Boolean(tEnd) &&
                        tStart <= w.endIso &&
                        tEnd >= w.startIso;
                      return (
                        <td
                          key={w.label}
                          className="border-l border-slate-100 px-1 py-2 text-center dark:border-slate-800/70"
                        >
                          {active && (
                            <div
                              className={`mx-auto h-3 w-full rounded-full ${
                                task.status === "TERMINE"
                                  ? "bg-emerald-600 dark:bg-emerald-500"
                                  : task.status === "EN_ATTENTE_CLIENT"
                                    ? "bg-amber-500 dark:bg-amber-400"
                                    : task.isMilestone
                                      ? "bg-violet-600 dark:bg-violet-500"
                                      : "bg-indigo-600 dark:bg-indigo-500"
                              }`}
                            />
                          )}
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openTaskDrawer(task)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        Détails
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Rich Task Detail Slide-Over Drawer (Description, Docs/Mail Links, Checklist, Priority, Labels) */}
      {activeDetailTask && (
        <TaskDetailDrawer
          key={activeDetailTask.id}
          task={activeDetailTask}
          phases={existingPhases}
          onClose={() => setActiveDetailTaskId(null)}
          onSave={async (payload) => {
            const ok = await onUpdateTask({
              ...payload,
              expectedUpdatedAt: activeDetailTask.updatedAt,
            });
            return ok;
          }}
          onDelete={async (taskId) => {
            setActiveDetailTaskId(null);
            await onDeleteTask(taskId);
          }}
        />
      )}

      {/* Customizable Task Creation Settings Modal */}
      <TaskCreationSettingsModal
        open={settingsModalOpen}
        settings={settings}
        phases={existingPhases}
        currentUserName={currentUser?.name ?? null}
        onChange={handleSettingsChange}
        onClose={() => setSettingsModalOpen(false)}
      />
    </section>
  );
}
