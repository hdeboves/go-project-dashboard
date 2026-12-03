"use client";

import { RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { useEffect } from "react";
import {
  DEFAULT_TASK_CREATION_SETTINGS,
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
  type TaskCreationSettings,
} from "@/lib/retroplanning/task-details";

interface TaskCreationSettingsModalProps {
  open: boolean;
  settings: TaskCreationSettings;
  phases: string[];
  currentUserName?: string | null;
  onChange: (next: TaskCreationSettings) => void;
  onClose: () => void;
}

export function TaskCreationSettingsModal({
  open,
  settings,
  phases,
  currentUserName,
  onChange,
  onClose,
}: TaskCreationSettingsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function patch(partial: Partial<TaskCreationSettings>) {
    onChange({ ...settings, ...partial });
  }

  function toggleField(field: keyof TaskCreationSettings["visibleFields"]) {
    onChange({
      ...settings,
      visibleFields: {
        ...settings.visibleFields,
        [field]: !settings.visibleFields[field],
      },
    });
  }

  return (
    <div
      onClick={onClose}
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Personnaliser la création de tâche"
        onClick={(e) => e.stopPropagation()}
        className="animate-dialog-in flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#111216]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-4 dark:border-white/[0.08]">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
              <SlidersHorizontal className="h-4 w-4 text-indigo-500" />
              Personnaliser la création de tâche
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              Adaptez les valeurs par défaut, la position d&apos;ajout et les
              champs affichés (façon Trello / Asana / Notion).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les paramètres"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 text-xs">
          {/* Position + Statut par défaut */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
                Position des nouvelles tâches
              </label>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-1 dark:border-white/[0.08] dark:bg-white/[0.03]">
                <button
                  type="button"
                  onClick={() => patch({ insertPosition: "TOP" })}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                    settings.insertPosition === "TOP"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  En haut de liste
                </button>
                <button
                  type="button"
                  onClick={() => patch({ insertPosition: "BOTTOM" })}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                    settings.insertPosition === "BOTTOM"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  En bas de liste
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
                Colonne / Statut par défaut
              </label>
              <select
                value={settings.defaultStatus}
                onChange={(e) =>
                  patch({
                    defaultStatus: e.target
                      .value as TaskCreationSettings["defaultStatus"],
                  })
                }
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
              >
                <option value="A_FAIRE">À faire</option>
                <option value="EN_COURS">En cours</option>
                <option value="EN_ATTENTE_CLIENT">Attente client</option>
              </select>
            </div>
          </div>

          {/* Assignation + Échéance */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
                Assignation par défaut
              </label>
              <select
                value={settings.defaultAssignee}
                onChange={(e) => patch({ defaultAssignee: e.target.value })}
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
              >
                <option value="NONE">Non assignée</option>
                <option value="ME">
                  M&apos;assigner automatiquement
                  {currentUserName ? ` (${currentUserName})` : ""}
                </option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
                Échéance par défaut
              </label>
              <select
                value={settings.defaultDueOffset}
                onChange={(e) =>
                  patch({
                    defaultDueOffset: e.target
                      .value as TaskCreationSettings["defaultDueOffset"],
                  })
                }
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
              >
                <option value="NONE">Aucune échéance</option>
                <option value="TODAY">Aujourd&apos;hui</option>
                <option value="TOMORROW">Demain (J+1)</option>
                <option value="PLUS_3D">Dans 3 jours (J+3)</option>
                <option value="PLUS_7D">Dans 1 semaine (J+7)</option>
              </select>
            </div>
          </div>

          {/* Phase + Priorité */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
                Phase par défaut
              </label>
              <select
                value={settings.defaultPhase}
                onChange={(e) => patch({ defaultPhase: e.target.value })}
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
              >
                <option value="__FIRST__">Première phase du projet</option>
                {phases.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
                Priorité par défaut
              </label>
              <div className="grid grid-cols-4 gap-1">
                {TASK_PRIORITIES.map((p) => {
                  const meta = TASK_PRIORITY_META[p];
                  const active = settings.defaultPriority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => patch({ defaultPriority: p })}
                      className={`rounded-lg py-1.5 text-[10.5px] font-semibold transition-all ${
                        active
                          ? `${meta.badgeClass} ring-1 ring-current`
                          : "bg-zinc-100 text-zinc-500 dark:bg-white/[0.05] dark:text-zinc-400"
                      }`}
                    >
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Comportement après création */}
          <div>
            <label className="mb-1.5 block text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
              Comportement juste après création
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "CLOSE", label: "Rester sur le tableau" },
                  { id: "KEEP_OPEN", label: "Créer en chaîne" },
                  { id: "OPEN_DETAIL", label: "Ouvrir la fiche détail" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ afterCreateBehavior: opt.id })}
                  className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                    settings.afterCreateBehavior === opt.id
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/15 dark:text-indigo-300"
                      : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Champs visibles dans le formulaire complet */}
          <div>
            <p className="mb-2 text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
              Champs affichés dans le formulaire de création
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: "description", label: "Description / Brief" },
                  { key: "links", label: "Liens Docs & Mails" },
                  { key: "checklist", label: "Sous-tâches / Checklist" },
                  { key: "priorityAndLabels", label: "Priorité & Étiquettes" },
                  { key: "dates", label: "Dates début & fin" },
                  { key: "milestone", label: "Option Jalon calendrier" },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 font-medium text-zinc-700 hover:border-indigo-300 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-200"
                >
                  <input
                    type="checkbox"
                    checked={settings.visibleFields[item.key]}
                    onChange={() => toggleField(item.key)}
                    className="h-3.5 w-3.5 accent-indigo-600"
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-200/80 px-5 py-3.5 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => onChange(DEFAULT_TASK_CREATION_SETTINGS)}
            className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Réinitialiser
          </button>
          <button
            type="button"
            onClick={onClose}
            className="go-btn-primary go-tactile rounded-xl px-4 py-1.5 text-xs font-semibold"
          >
            Terminé
          </button>
        </div>
      </div>
    </div>
  );
}
