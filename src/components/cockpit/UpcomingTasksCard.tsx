"use client";

import { Check, Plus, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  COCKPIT_OPEN_TASK_MODAL_EVENT,
  COCKPIT_TASK_CREATED_EVENT,
} from "@/components/cockpit/CockpitTaskModal";
import { getParisTodayIso } from "@/lib/shared/dates";
import { showToast } from "@/lib/toast";

export interface CockpitTaskItem {
  id: string;
  tache: string;
  phase: string;
  owner: string | null;
  endDate: string | null;
  status: string;
}

const TASK_STATUS_LABEL: Record<string, string> = {
  A_FAIRE: "À faire",
  EN_COURS: "En cours",
  EN_ATTENTE_CLIENT: "Attente client",
  TERMINE: "Terminé",
};

function formatShortDate(iso: string | null): string {
  if (!iso) return "Sans date";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

export function UpcomingTasksCard({
  projectId,
  initialTasks,
  phases = [],
}: {
  projectId: string;
  initialTasks: CockpitTaskItem[];
  phases?: string[];
}) {
  const router = useRouter();
  const [recentCreated, setRecentCreated] = useState<CockpitTaskItem[]>([]);
  const [completedIds, setCompletedIds] = useState<Set<string>>(
    () => new Set()
  );
  const [justCompletedIds, setJustCompletedIds] = useState<Set<string>>(
    () => new Set()
  );
  const completeTimersRef = useRef<
    Map<string, ReturnType<typeof setTimeout>>
  >(new Map());
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickDate, setQuickDate] = useState("");
  const [addingTask, setAddingTask] = useState(false);
  const todayIso = getParisTodayIso();

  useEffect(() => {
    const timers = completeTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const recentIds = useMemo(
    () => new Set(recentCreated.map((t) => t.id)),
    [recentCreated]
  );

  useEffect(() => {
    const onTaskCreated = (event: Event) => {
      const detail = (
        event as CustomEvent<{ projectId?: string; task?: CockpitTaskItem }>
      ).detail;
      if (!detail?.task || detail.projectId !== projectId) return;
      const created = detail.task;
      setRecentCreated((prev) => [
        created,
        ...prev.filter((t) => t.id !== created.id),
      ]);
      setCompletedIds((prev) => {
        if (!prev.has(created.id)) return prev;
        const next = new Set(prev);
        next.delete(created.id);
        return next;
      });
    };
    window.addEventListener(COCKPIT_TASK_CREATED_EVENT, onTaskCreated);
    return () =>
      window.removeEventListener(COCKPIT_TASK_CREATED_EVENT, onTaskCreated);
  }, [projectId]);

  const tasks = useMemo(() => {
    const seen = new Set<string>();
    const merged: CockpitTaskItem[] = [];
    for (const item of [...recentCreated, ...initialTasks]) {
      if (completedIds.has(item.id) || seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
      if (merged.length >= 6) break;
    }
    return merged;
  }, [recentCreated, initialTasks, completedIds]);

  const defaultPhase =
    phases[0]?.trim() || tasks[0]?.phase?.trim() || "Production";

  function openTaskModal(prefill?: { title?: string; endDate?: string }) {
    window.dispatchEvent(
      new CustomEvent(COCKPIT_OPEN_TASK_MODAL_EVENT, {
        detail: {
          projectId,
          title: prefill?.title,
          endDate: prefill?.endDate,
        },
      })
    );
  }

  function revertTaskCompletion(taskId: string) {
    const existingTimer = completeTimersRef.current.get(taskId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      completeTimersRef.current.delete(taskId);
    }
    setJustCompletedIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
    setCompletedIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
  }

  async function handleCompleteTask(task: CockpitTaskItem) {
    const prevStatus = task.status;
    setCompletingId(task.id);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      setCompletedIds((prev) => {
        const next = new Set(prev);
        next.add(task.id);
        return next;
      });
    } else {
      setJustCompletedIds((prev) => {
        const next = new Set(prev);
        next.add(task.id);
        return next;
      });
      const existing = completeTimersRef.current.get(task.id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        completeTimersRef.current.delete(task.id);
        setJustCompletedIds((prev) => {
          const next = new Set(prev);
          next.delete(task.id);
          return next;
        });
        setCompletedIds((prev) => {
          const next = new Set(prev);
          next.add(task.id);
          return next;
        });
      }, 180);
      completeTimersRef.current.set(task.id, timer);
    }

    try {
      const res = await fetch(`/api/projects/${projectId}/retroplanning`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: task.id, status: "TERMINE" }),
      });
      if (!res.ok) {
        revertTaskCompletion(task.id);
        showToast("Impossible de clôturer cette tâche.", "error");
        return;
      }
      showToast(`Tâche terminée : « ${task.tache} »`, "success", {
        action: {
          label: "Annuler",
          onClick: () => {
            revertTaskCompletion(task.id);
            setRecentCreated((curr) =>
              curr.some((t) => t.id === task.id) ? curr : [task, ...curr]
            );
            void fetch(`/api/projects/${projectId}/retroplanning`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: task.id, status: prevStatus }),
            }).then(() => {
              window.dispatchEvent(new CustomEvent("go:shell-refresh"));
              router.refresh();
            });
          },
        },
      });
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      router.refresh();
    } catch {
      revertTaskCompletion(task.id);
      showToast(
        "Connexion interrompue. Impossible de clôturer cette tâche.",
        "error"
      );
    } finally {
      setCompletingId(null);
    }
  }

  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title || addingTask) return;
    setAddingTask(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/retroplanning`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phase: defaultPhase,
          etape: "Général",
          tache: title,
          status: "A_FAIRE",
          endDate: quickDate || null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        task?: CockpitTaskItem;
        error?: string;
      };
      if (!res.ok || !json.task) {
        showToast(json.error ?? "Impossible d'ajouter la tâche.", "error");
        return;
      }
      const created = json.task;
      setRecentCreated((prev) => [
        created,
        ...prev.filter((t) => t.id !== created.id),
      ]);
      setQuickTitle("");
      setQuickDate("");
      showToast(`Tâche ajoutée : « ${title} »`);
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      router.refresh();
    } catch {
      showToast("Erreur réseau lors de la création de la tâche.", "error");
    } finally {
      setAddingTask(false);
    }
  }

  return (
    <section className="go-card rounded-2xl p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
            Prochaines tâches
          </h2>
          {tasks.length > 0 && (
            <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300">
              {tasks.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => openTaskModal()}
            className="go-tactile inline-flex items-center gap-1 rounded-lg border border-indigo-500/20 bg-indigo-500/[0.08] px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:border-indigo-400/25 dark:bg-indigo-400/[0.12] dark:text-indigo-300 dark:hover:bg-indigo-400/20"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouvelle tâche
          </button>
          <Link
            href="/retroplanning"
            className="shrink-0 text-xs font-semibold text-zinc-500 transition-colors hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-300"
          >
            Tout voir →
          </Link>
        </div>
      </div>

      {tasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-200/80 bg-zinc-50/50 py-6 text-center dark:border-white/[0.08] dark:bg-white/[0.02]">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Aucune tâche en cours sur ce projet.
          </p>
          <button
            type="button"
            onClick={() => openTaskModal()}
            className="go-btn-primary go-tactile mt-3 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" />
            Créer une tâche
          </button>
        </div>
      ) : (
        <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
          {tasks.map((task) => {
            const isLate =
              task.endDate !== null && task.endDate.slice(0, 10) < todayIso;
            const isJustCompleted = justCompletedIds.has(task.id);
            const isNewlyAdded = recentIds.has(task.id);
            return (
              <div
                key={task.id}
                className={`-mx-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl px-2.5 py-3 text-xs transition-[background-color,opacity,transform] duration-150 ease-out-quint ${
                  isNewlyAdded ? "animate-row-in" : ""
                } ${
                  isJustCompleted
                    ? "pointer-events-none opacity-40"
                    : "hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.035]"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <button
                    type="button"
                    disabled={completingId === task.id || isJustCompleted}
                    onClick={() => void handleCompleteTask(task)}
                    title="Marquer comme terminée"
                    aria-label={`Terminer ${task.tache}`}
                    className="group -m-1.5 mt-0 flex h-8 w-8 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <span
                      className={`flex h-4.5 w-4.5 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-out-quint group-active:scale-[0.88] ${
                        isJustCompleted
                          ? "animate-check-pop border-emerald-500 bg-emerald-500 text-white"
                          : "border-zinc-300 text-transparent group-hover:border-emerald-500 group-hover:bg-emerald-500/10 group-hover:text-emerald-600 dark:border-zinc-600 dark:group-hover:border-emerald-400 dark:group-hover:bg-emerald-400/15 dark:group-hover:text-emerald-300"
                      }`}
                    >
                      <Check className="h-3 w-3 stroke-[2.5]" />
                    </span>
                  </button>
                  <Link
                    href={`/retroplanning?taskId=${task.id}`}
                    className="min-w-0 flex-1"
                  >
                    <p
                      className={`truncate text-[13.5px] font-semibold transition-colors duration-150 ${
                        isJustCompleted
                          ? "text-zinc-400 line-through dark:text-zinc-500"
                          : "text-zinc-900 hover:text-indigo-600 dark:text-zinc-100 dark:hover:text-indigo-300"
                      }`}
                    >
                      {task.tache}
                    </p>
                    <p className="mt-0.5 truncate text-[11.5px] text-zinc-500 dark:text-zinc-400">
                      {task.phase}
                      {task.owner ? ` · ${task.owner}` : ""}
                    </p>
                  </Link>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`whitespace-nowrap rounded-md px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                      isLate
                        ? "bg-rose-500/12 font-semibold text-rose-600 dark:text-rose-300"
                        : "text-zinc-500 dark:text-zinc-400"
                    }`}
                  >
                    {formatShortDate(task.endDate)}
                  </span>
                  {isLate && (
                    <span className="whitespace-nowrap rounded-full bg-rose-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">
                      En retard
                    </span>
                  )}
                  <span
                    className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                      task.status === "EN_ATTENTE_CLIENT"
                        ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                        : task.status === "EN_COURS"
                          ? "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300"
                          : "bg-zinc-100 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300"
                    }`}
                  >
                    {TASK_STATUS_LABEL[task.status] ?? task.status}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Linear-style inline quick task composer */}
      <form
        onSubmit={(e) => void handleQuickAdd(e)}
        className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200/90 bg-zinc-50/90 px-3 py-2 transition-all focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-500/15 dark:border-white/[0.08] dark:bg-white/[0.03] dark:focus-within:border-indigo-400/60 dark:focus-within:bg-[#171920]"
      >
        <Plus className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
        <input
          type="text"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder="Ajouter une tâche rapide (Entrée)…"
          aria-label="Ajouter une tâche rapide"
          disabled={addingTask}
          className="min-w-[160px] flex-1 bg-transparent text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
        />
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={quickDate}
            onChange={(e) => setQuickDate(e.target.value)}
            aria-label="Échéance rapide (optionnel)"
            title="Échéance (optionnel)"
            disabled={addingTask}
            className="rounded-lg border border-zinc-200 bg-white px-2 py-1 font-mono text-[11px] text-zinc-700 focus:border-indigo-500 focus-visible:outline-none dark:border-white/[0.09] dark:bg-white/[0.05] dark:text-zinc-200"
          />
          <button
            type="button"
            onClick={() =>
              openTaskModal({
                title: quickTitle.trim(),
                endDate: quickDate || undefined,
              })
            }
            title="Plus d'options (responsable, phase, statut…)"
            aria-label="Ouvrir les options complètes de la tâche"
            className="go-tactile rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-500 hover:border-indigo-300 hover:text-indigo-600 dark:border-white/[0.09] dark:bg-white/[0.05] dark:text-zinc-400 dark:hover:border-indigo-400/50 dark:hover:text-indigo-300"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
          <button
            type="submit"
            disabled={addingTask || !quickTitle.trim()}
            className="go-btn-primary go-tactile rounded-lg px-3 py-1 text-xs font-semibold disabled:opacity-40"
          >
            {addingTask ? "…" : "Ajouter"}
          </button>
        </div>
      </form>
    </section>
  );
}
