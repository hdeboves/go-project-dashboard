"use client";

import {
  AlignLeft,
  Calendar,
  Check,
  CheckSquare,
  ExternalLink,
  FileText,
  Flag,
  FolderOpen,
  Link2,
  Mail,
  Plus,
  Tag,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  PRESET_TASK_LABELS,
  TASK_LINK_KINDS,
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
  type TaskChecklistItem,
  type TaskDetails,
  type TaskLink,
  type TaskLinkKind,
  type TaskPriority,
  getTaskLabelClass,
  inferTaskLinkKind,
  normalizeTaskLinkUrl,
  parseTaskDetails,
  serializeTaskDetails,
} from "@/lib/retroplanning/task-details";

export interface TaskDetailTarget {
  id: string;
  phase: string;
  etape: string | null;
  tache: string;
  owner: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  isMilestone: boolean;
  milestoneType: string | null;
  detailsJson?: string | null;
  updatedAt: string;
}

interface TaskDetailDrawerProps {
  task: TaskDetailTarget;
  phases: string[];
  onClose: () => void;
  onSave: (payload: {
    id: string;
    tache?: string;
    phase?: string;
    etape?: string;
    owner?: string;
    startDate?: string | null;
    endDate?: string | null;
    status?: string;
    isMilestone?: boolean;
    milestoneType?: string | null;
    detailsJson?: string;
  }) => Promise<boolean>;
  onDelete: (taskId: string) => Promise<void>;
}

const STATUS_OPTIONS = [
  {
    id: "A_FAIRE",
    label: "À faire",
    activeClass: "bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900",
  },
  {
    id: "EN_COURS",
    label: "En cours",
    activeClass: "bg-sky-600 text-white",
  },
  {
    id: "EN_ATTENTE_CLIENT",
    label: "Attente client",
    activeClass: "bg-amber-600 text-white",
  },
  {
    id: "TERMINE",
    label: "Terminé",
    activeClass: "bg-emerald-600 text-white",
  },
] as const;

function isoPrefix(val: string | null | undefined): string {
  return val ? val.slice(0, 10) : "";
}

function makeClientId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function TaskDetailDrawer({
  task,
  phases,
  onClose,
  onSave,
  onDelete,
}: TaskDetailDrawerProps) {
  const initialDetails = parseTaskDetails(task.detailsJson);

  const [tache, setTache] = useState(task.tache);
  const [phase, setPhase] = useState(task.phase);
  const [etape, setEtape] = useState(task.etape ?? "");
  const [owner, setOwner] = useState(task.owner ?? "");
  const [startDate, setStartDate] = useState(isoPrefix(task.startDate));
  const [endDate, setEndDate] = useState(isoPrefix(task.endDate));
  const [status, setStatus] = useState(task.status);
  const [isMilestone, setIsMilestone] = useState(task.isMilestone);
  const [milestoneType, setMilestoneType] = useState(
    task.milestoneType ?? "CUSTOM"
  );

  const [description, setDescription] = useState(initialDetails.description);
  const [priority, setPriority] = useState<TaskPriority>(initialDetails.priority);
  const [labels, setLabels] = useState<string[]>(initialDetails.labels);
  const [links, setLinks] = useState<TaskLink[]>(initialDetails.links);
  const [checklist, setChecklist] = useState<TaskChecklistItem[]>(
    initialDetails.checklist
  );

  const [customLabel, setCustomLabel] = useState("");
  const [newLinkKind, setNewLinkKind] = useState<TaskLinkKind>("DRIVE");
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [newCheckText, setNewCheckText] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function buildDetails(overrides?: Partial<TaskDetails>): TaskDetails {
    return {
      description,
      priority,
      labels,
      links,
      checklist,
      ...overrides,
    };
  }

  async function persistDetailsImmediately(overrides: Partial<TaskDetails>) {
    const nextJson = serializeTaskDetails(buildDetails(overrides));
    await onSave({
      id: task.id,
      detailsJson: nextJson,
    });
  }

  async function handleSaveAll(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const ok = await onSave({
        id: task.id,
        tache: tache.trim() || task.tache,
        phase: phase.trim() || task.phase,
        etape: etape.trim() || "Général",
        owner: owner.trim(),
        startDate: startDate || null,
        endDate: endDate || null,
        status,
        isMilestone,
        milestoneType: isMilestone ? milestoneType : null,
        detailsJson: serializeTaskDetails(buildDetails()),
      });
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  }

  function handleAddLink() {
    const rawUrl = newLinkUrl.trim();
    if (!rawUrl) return;
    const inferred =
      newLinkKind === "URL" ? inferTaskLinkKind(rawUrl) : newLinkKind;
    const normalizedUrl = normalizeTaskLinkUrl(rawUrl, inferred);
    if (!normalizedUrl) return;

    const fallbackLabel =
      inferred === "DRIVE"
        ? "Document Drive"
        : inferred === "EMAIL"
          ? "Fil email"
          : rawUrl.replace(/^https?:\/\//i, "").slice(0, 48);

    const nextLinks: TaskLink[] = [
      ...links,
      {
        id: makeClientId("lnk"),
        kind: inferred,
        label: newLinkLabel.trim() || fallbackLabel,
        url: normalizedUrl,
      },
    ];
    setLinks(nextLinks);
    setNewLinkLabel("");
    setNewLinkUrl("");
    void persistDetailsImmediately({ links: nextLinks });
  }

  function handleRemoveLink(linkId: string) {
    const nextLinks = links.filter((l) => l.id !== linkId);
    setLinks(nextLinks);
    void persistDetailsImmediately({ links: nextLinks });
  }

  function handleAddChecklistItem() {
    const text = newCheckText.trim();
    if (!text) return;
    const nextChecklist: TaskChecklistItem[] = [
      ...checklist,
      { id: makeClientId("chk"), text, done: false },
    ];
    setChecklist(nextChecklist);
    setNewCheckText("");
    void persistDetailsImmediately({ checklist: nextChecklist });
  }

  function handleToggleChecklistItem(itemId: string) {
    const nextChecklist = checklist.map((c) =>
      c.id === itemId ? { ...c, done: !c.done } : c
    );
    setChecklist(nextChecklist);
    void persistDetailsImmediately({ checklist: nextChecklist });
  }

  function handleRemoveChecklistItem(itemId: string) {
    const nextChecklist = checklist.filter((c) => c.id !== itemId);
    setChecklist(nextChecklist);
    void persistDetailsImmediately({ checklist: nextChecklist });
  }

  function handleToggleLabel(name: string) {
    const clean = name.trim();
    if (!clean) return;
    const exists = labels.some((l) => l.toLowerCase() === clean.toLowerCase());
    const nextLabels = exists
      ? labels.filter((l) => l.toLowerCase() !== clean.toLowerCase())
      : [...labels, clean];
    setLabels(nextLabels);
    void persistDetailsImmediately({ labels: nextLabels });
  }

  const checkDoneCount = checklist.filter((c) => c.done).length;
  const checkPct =
    checklist.length > 0
      ? Math.round((checkDoneCount / checklist.length) * 100)
      : 0;

  return (
    <div
      onClick={onClose}
      className="animate-backdrop-in fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Détails de la tâche : ${task.tache}`}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-2xl flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-white/[0.09] dark:bg-[#111216]"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-3.5 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setStatus(opt.id);
                  void onSave({ id: task.id, status: opt.id });
                }}
                className={`go-tactile rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  status === opt.id
                    ? opt.activeClass
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:text-zinc-300 dark:hover:bg-white/[0.12]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche tâche"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <form
          onSubmit={(e) => void handleSaveAll(e)}
          className="flex-1 space-y-5 overflow-y-auto px-5 py-5"
        >
          {/* Editable Title */}
          <div>
            <input
              type="text"
              value={tache}
              onChange={(e) => setTache(e.target.value)}
              placeholder="Nom de la tâche"
              className="w-full rounded-xl border border-transparent bg-transparent px-1 py-1 text-lg font-bold tracking-tight text-zinc-950 focus:border-indigo-400 focus:bg-zinc-50 focus:px-2.5 focus:outline-none dark:text-white dark:focus:bg-white/[0.04]"
            />
          </div>

          {/* Core Properties Grid (Notion / Asana style) */}
          <div className="grid gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 sm:grid-cols-2 dark:border-white/[0.08] dark:bg-white/[0.025]">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                <FolderOpen className="h-3 w-3" />
                Phase / Section
              </label>
              <input
                type="text"
                list="task-detail-phases"
                value={phase}
                onChange={(e) => setPhase(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
              />
              <datalist id="task-detail-phases">
                {phases.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                <User className="h-3 w-3" />
                Responsable
              </label>
              <input
                type="text"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="ex : Paul, Hugo, Client..."
                className="w-full rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                <Calendar className="h-3 w-3" />
                Début → Échéance
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-2 py-1.5 text-[11px] text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
                />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-2 py-1.5 text-[11px] text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                <Flag className="h-3 w-3" />
                Priorité
              </label>
              <div className="grid grid-cols-4 gap-1">
                {TASK_PRIORITIES.map((p) => {
                  const meta = TASK_PRIORITY_META[p];
                  const active = priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setPriority(p);
                        void persistDetailsImmediately({ priority: p });
                      }}
                      className={`rounded-lg px-1.5 py-1.5 text-[10.5px] font-semibold transition-all ${
                        active
                          ? `${meta.badgeClass} ring-1 ring-current`
                          : "bg-white text-zinc-500 hover:bg-zinc-100 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:bg-white/[0.08]"
                      }`}
                    >
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-200">
                <input
                  type="checkbox"
                  checked={isMilestone}
                  onChange={(e) => setIsMilestone(e.target.checked)}
                  className="h-3.5 w-3.5 accent-indigo-600"
                />
                Jalon clé (synchronisable au calendrier)
              </label>
              {isMilestone && (
                <select
                  value={milestoneType}
                  onChange={(e) => setMilestoneType(e.target.value)}
                  className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-800 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-white"
                >
                  <option value="INFLUENCE">Influence</option>
                  <option value="RELEASE">Release / Mise en ligne</option>
                  <option value="CLIENT_VALIDATION">Validation client</option>
                  <option value="CUSTOM">Jalon personnalisé</option>
                </select>
              )}
            </div>
          </div>

          {/* Labels / Tags */}
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-100">
              <Tag className="h-3.5 w-3.5 text-indigo-500" />
              Étiquettes
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_TASK_LABELS.map((preset) => {
                const active = labels.some(
                  (l) => l.toLowerCase() === preset.name.toLowerCase()
                );
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => handleToggleLabel(preset.name)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-all ${
                      active
                        ? `${preset.colorClass} ring-1 ring-current`
                        : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200/70 dark:bg-white/[0.05] dark:text-zinc-400"
                    }`}
                  >
                    {active ? "✓ " : "+ "}
                    {preset.name}
                  </button>
                );
              })}
              {labels
                .filter(
                  (l) =>
                    !PRESET_TASK_LABELS.some(
                      (p) => p.name.toLowerCase() === l.toLowerCase()
                    )
                )
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    onClick={() => handleToggleLabel(custom)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-current ${getTaskLabelClass(custom)}`}
                  >
                    ✓ {custom} ×
                  </button>
                ))}
              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (customLabel.trim()) {
                        handleToggleLabel(customLabel);
                        setCustomLabel("");
                      }
                    }
                  }}
                  placeholder="+ Tag perso"
                  className="w-24 rounded-full border border-dashed border-zinc-300 bg-transparent px-2.5 py-0.5 text-[11px] text-zinc-700 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none dark:border-white/[0.15] dark:text-zinc-200"
                />
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-100">
              <AlignLeft className="h-3.5 w-3.5 text-indigo-500" />
              Description &amp; contexte
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ajoutez le brief détaillé, les notes de réunion, les contraintes client ou des instructions..."
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-100 dark:focus:bg-white/[0.06]"
            />
          </div>

          {/* Links to Docs, Emails & External URLs */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-100">
                <Link2 className="h-3.5 w-3.5 text-indigo-500" />
                Liens vers documents, mails &amp; ressources ({links.length})
              </p>
            </div>

            {links.length > 0 && (
              <div className="space-y-1.5">
                {links.map((lnk) => (
                  <div
                    key={lnk.id}
                    className="group flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/60 px-3 py-2 dark:border-white/[0.08] dark:bg-white/[0.03]"
                  >
                    <a
                      href={lnk.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-xs font-semibold text-zinc-900 hover:text-indigo-600 dark:text-zinc-100 dark:hover:text-indigo-300"
                    >
                      {lnk.kind === "DRIVE" ? (
                        <FileText className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : lnk.kind === "EMAIL" ? (
                        <Mail className="h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
                      ) : (
                        <ExternalLink className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-400" />
                      )}
                      <span className="truncate">{lnk.label}</span>
                      <span className="hidden truncate font-mono text-[11px] font-normal text-zinc-400 sm:inline">
                        {lnk.url.replace(/^https?:\/\//i, "").slice(0, 42)}
                      </span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleRemoveLink(lnk.id)}
                      aria-label={`Supprimer le lien ${lnk.label}`}
                      className="rounded-md p-1 text-zinc-400 opacity-70 hover:bg-rose-50 hover:text-rose-600 hover:opacity-100 dark:hover:bg-rose-500/15"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-dashed border-zinc-300/90 bg-zinc-50/40 p-2.5 dark:border-white/[0.12] dark:bg-white/[0.02]">
              <div className="mb-2 flex flex-wrap items-center gap-1">
                {TASK_LINK_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setNewLinkKind(k)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                      newLinkKind === k
                        ? "bg-indigo-600 text-white"
                        : "bg-white text-zinc-600 hover:bg-zinc-100 dark:bg-white/[0.05] dark:text-zinc-300"
                    }`}
                  >
                    {k === "DRIVE" && <FileText className="h-3 w-3" />}
                    {k === "EMAIL" && <Mail className="h-3 w-3" />}
                    {k === "URL" && <ExternalLink className="h-3 w-3" />}
                    {k === "DRIVE"
                      ? "Document / Drive"
                      : k === "EMAIL"
                        ? "Lien Mail / Gmail"
                        : "Lien Web"}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  value={newLinkLabel}
                  onChange={(e) => setNewLinkLabel(e.target.value)}
                  placeholder="Titre (ex : Brief client, Fil Gmail...)"
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none sm:col-span-4 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
                />
                <input
                  type="text"
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddLink();
                    }
                  }}
                  placeholder={
                    newLinkKind === "EMAIL"
                      ? "URL mail.google.com/... ou adresse@..."
                      : "Collez l'URL Google Drive, Docs, Notion, Figma..."
                  }
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none sm:col-span-6 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleAddLink}
                  disabled={!newLinkUrl.trim()}
                  className="go-tactile inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 sm:col-span-2"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter
                </button>
              </div>
            </div>
          </div>

          {/* Subtasks / Checklist (Trello / Asana style) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-100">
                <CheckSquare className="h-3.5 w-3.5 text-indigo-500" />
                Sous-tâches / Checklist
              </p>
              {checklist.length > 0 && (
                <span className="font-mono text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
                  {checkDoneCount}/{checklist.length} ({checkPct}%)
                </span>
              )}
            </div>

            {checklist.length > 0 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-white/[0.08]">
                <div
                  style={{ width: `${checkPct}%` }}
                  className={`h-full rounded-full transition-[width] duration-200 ${
                    checkPct === 100 ? "bg-emerald-500" : "bg-indigo-500"
                  }`}
                />
              </div>
            )}

            <div className="space-y-1.5">
              {checklist.map((item) => (
                <div
                  key={item.id}
                  className="group flex items-center justify-between gap-2 rounded-xl border border-zinc-200/70 bg-white px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.025]"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleChecklistItem(item.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        item.done
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-zinc-300 bg-white dark:border-zinc-600 dark:bg-transparent"
                      }`}
                    >
                      {item.done && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    </span>
                    <span
                      className={`text-xs ${
                        item.done
                          ? "text-zinc-400 line-through"
                          : "font-medium text-zinc-800 dark:text-zinc-100"
                      }`}
                    >
                      {item.text}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveChecklistItem(item.id)}
                    aria-label="Supprimer cette sous-tâche"
                    className="rounded p-1 text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newCheckText}
                onChange={(e) => setNewCheckText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddChecklistItem();
                  }
                }}
                placeholder="+ Ajouter une étape ou sous-tâche (Entrée)"
                className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-white"
              />
              <button
                type="button"
                onClick={handleAddChecklistItem}
                disabled={!newCheckText.trim()}
                className="go-tactile rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-40 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-zinc-200"
              >
                Ajouter
              </button>
            </div>
          </div>

          <input type="hidden" value={etape} onChange={(e) => setEtape(e.target.value)} />
        </form>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 px-5 py-3.5 dark:border-white/[0.08]">
          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                Supprimer cette tâche ?
              </span>
              <button
                type="button"
                onClick={() => {
                  void onDelete(task.id);
                  onClose();
                }}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600 dark:border-white/[0.1] dark:text-zinc-300"
              >
                Non
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer
            </button>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-zinc-200"
            >
              Fermer
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAll()}
              className="go-btn-primary go-tactile rounded-xl px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              {saving ? "Enregistrement..." : "Enregistrer"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
