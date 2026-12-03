"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  BookOpenCheck,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  ClipboardList,
  ExternalLink,
  FileText,
  Globe,
  History,
  Lightbulb,
  ListChecks,
  PackageCheck,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Target,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CLIENT_ROLE_LABELS,
  type ProjectClientContact,
  type ProjectClientRole,
  type ProjectDeliverableItem,
  type ProjectExpectedKpi,
  type ProjectFicheData,
  formatWebsiteDisplay,
  normalizeWebsiteUrl,
} from "@/lib/projects/fiche";
import {
  formatAuditActionFr,
  formatAuditDetailsFr,
} from "@/lib/shared/audit-labels";
import { showToast } from "@/lib/toast";

export interface FicheAuditItem {
  id: string;
  actor: string;
  action: string;
  detailsJson: string;
  createdAt: string;
}

export interface SuggestedDeliverableOption {
  title: string;
  category: string;
  validated?: boolean;
}

export interface ProjectFicheMetrics {
  budgetSoldHt: number;
  budgetStatusLabel: string;
  budgetStatusTone: "indigo" | "emerald" | "amber" | "rose";
  pendingInvoices: number;
  startDateLabel: string;
  endDateLabel: string;
  countdownLabel: string;
  countdownTone: "indigo" | "amber" | "rose" | "emerald" | "slate";
  timeProgressPct: number;
  hasDates: boolean;
  doneTasks: number;
  totalTasks: number;
  tasksPct: number;
  lateTasksCount: number;
}

interface ProjectFicheCardProps {
  projectId: string;
  codeProjet: string;
  metrics: ProjectFicheMetrics;
  initialFiche: ProjectFicheData;
  initialAuditLogs: FicheAuditItem[];
  suggestedDeliverables: SuggestedDeliverableOption[];
  canEdit: boolean;
}

function formatEurCompact(val: number): string {
  const rounded = Math.round(Number.isFinite(val) ? val : 0);
  const formatted = rounded
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  return `${formatted}\u00A0€`;
}

type EditTab = "infos" | "deliverables" | "risks" | "history";

function formatShortDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}

function formatActorLabel(actor: string): string {
  const clean = actor.trim();
  if (!clean || clean === "user") return "Équipe";
  if (clean.startsWith("system:")) return "Système";
  if (clean.includes("@")) {
    const local = clean.split("@")[0].replace(/[._-]+/g, " ").trim();
    const first = local.split(/\s+/)[0] ?? local;
    return first ? first.charAt(0).toUpperCase() + first.slice(1) : clean;
  }
  return clean;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function ProjectFicheCard({
  projectId,
  codeProjet,
  metrics,
  initialFiche,
  initialAuditLogs,
  suggestedDeliverables,
  canEdit,
}: ProjectFicheCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<EditTab>("infos");
  const [fiche, setFiche] = useState<ProjectFicheData>(initialFiche);
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    JSON.stringify(initialFiche)
  );
  const [saving, setSaving] = useState(false);
  const [auditLogs, setAuditLogs] =
    useState<FicheAuditItem[]>(initialAuditLogs);

  const [newKpiLabel, setNewKpiLabel] = useState("");
  const [newKpiTarget, setNewKpiTarget] = useState("");
  const [newDelivTitle, setNewDelivTitle] = useState("");
  const [newDelivCat, setNewDelivCat] = useState("");

  const isDirty = useMemo(
    () => JSON.stringify(fiche) !== savedSnapshot,
    [fiche, savedSnapshot]
  );

  const validatedDeliverablesCount = useMemo(
    () => fiche.deliverables.filter((d) => d.validated).length,
    [fiche.deliverables]
  );
  const totalDeliverablesCount = fiche.deliverables.length;
  const achievedKpisCount = useMemo(
    () => fiche.kpis.filter((k) => k.achieved).length,
    [fiche.kpis]
  );

  const persistFiche = useCallback(
    async (
      nextData: ProjectFicheData,
      opts?: { silentToast?: boolean; toastMessage?: string }
    ) => {
      if (!canEdit) return;
      setSaving(true);
      try {
        const res = await fetch(`/api/projects/${projectId}/fiche`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(nextData),
        });
        const json = (await res.json().catch(() => ({}))) as {
          fiche?: ProjectFicheData;
          auditEntry?: FicheAuditItem;
          summary?: string;
          error?: string;
        };
        if (!res.ok || !json.fiche) {
          showToast(
            json.error ?? "Impossible d'enregistrer la fiche projet.",
            "error"
          );
          return;
        }
        setFiche(json.fiche);
        setSavedSnapshot(JSON.stringify(json.fiche));
        if (json.auditEntry) {
          setAuditLogs((prev) =>
            [
              json.auditEntry!,
              ...prev.filter((l) => l.id !== json.auditEntry!.id),
            ].slice(0, 8)
          );
        }
        if (!opts?.silentToast) {
          showToast(
            opts?.toastMessage ?? json.summary ?? "Fiche projet enregistrée."
          );
        }
      } catch {
        showToast("Erreur réseau lors de l'enregistrement.", "error");
      } finally {
        setSaving(false);
      }
    },
    [canEdit, projectId]
  );

  useEffect(() => {
    if (!expanded || !isDirty || !canEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void persistFiche(fiche);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded, isDirty, canEdit, fiche, persistFiche]);

  function handleAddClient() {
    const nextRole: ProjectClientRole = fiche.clients.some(
      (c) => c.role === "AGENCE_INTERMEDIAIRE"
    )
      ? "PARTENAIRE"
      : "AGENCE_INTERMEDIAIRE";
    const nextClient: ProjectClientContact = {
      id: uid("cli"),
      name: "",
      role: nextRole,
      websiteUrl: "",
    };
    setFiche((prev) => ({ ...prev, clients: [...prev.clients, nextClient] }));
  }

  function handleUpdateClient(
    id: string,
    patch: Partial<ProjectClientContact>
  ) {
    setFiche((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  }

  function handleRemoveClient(id: string) {
    setFiche((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== id),
    }));
  }

  function handleAddKpi(e: React.FormEvent) {
    e.preventDefault();
    const label = newKpiLabel.trim();
    if (!label) return;
    const item: ProjectExpectedKpi = {
      id: uid("kpi"),
      label,
      target: newKpiTarget.trim(),
      achieved: false,
    };
    const next = { ...fiche, kpis: [...fiche.kpis, item] };
    setFiche(next);
    setNewKpiLabel("");
    setNewKpiTarget("");
    void persistFiche(next, { toastMessage: `KPI ajouté : « ${label} »` });
  }

  function handleToggleKpi(id: string) {
    if (!canEdit) return;
    const next = {
      ...fiche,
      kpis: fiche.kpis.map((k) =>
        k.id === id ? { ...k, achieved: !k.achieved } : k
      ),
    };
    setFiche(next);
    void persistFiche(next, { silentToast: true });
  }

  function handleRemoveKpi(id: string) {
    if (!canEdit) return;
    const next = {
      ...fiche,
      kpis: fiche.kpis.filter((k) => k.id !== id),
    };
    setFiche(next);
    void persistFiche(next, { silentToast: true });
  }

  function handleAddDeliverable(e: React.FormEvent) {
    e.preventDefault();
    const title = newDelivTitle.trim();
    if (!title) return;
    const item: ProjectDeliverableItem = {
      id: uid("deliv"),
      title,
      category: newDelivCat.trim(),
      dueDate: "",
      validated: false,
      validatedBy: null,
      validatedAt: null,
    };
    const next = { ...fiche, deliverables: [...fiche.deliverables, item] };
    setFiche(next);
    setNewDelivTitle("");
    setNewDelivCat("");
    void persistFiche(next, { toastMessage: `Livrable ajouté : « ${title} »` });
  }

  function handleToggleDeliverable(id: string) {
    if (!canEdit) return;
    const target = fiche.deliverables.find((d) => d.id === id);
    const nextValidated = !target?.validated;
    const next: ProjectFicheData = {
      ...fiche,
      deliverables: fiche.deliverables.map((d) =>
        d.id === id ? { ...d, validated: nextValidated } : d
      ),
    };
    setFiche(next);
    void persistFiche(next, {
      toastMessage: nextValidated
        ? `Livrable validé : « ${target?.title ?? ""} »`
        : `Validation retirée : « ${target?.title ?? ""} »`,
    });
  }

  function handleRemoveDeliverable(id: string) {
    if (!canEdit) return;
    const next = {
      ...fiche,
      deliverables: fiche.deliverables.filter((d) => d.id !== id),
    };
    setFiche(next);
    void persistFiche(next, { silentToast: true });
  }

  function handleImportSuggestedDeliverables() {
    if (!canEdit || suggestedDeliverables.length === 0) return;
    const existingTitles = new Set(
      fiche.deliverables.map((d) => d.title.trim().toLowerCase())
    );
    const toAdd: ProjectDeliverableItem[] = [];
    for (const s of suggestedDeliverables) {
      if (existingTitles.has(s.title.trim().toLowerCase())) continue;
      existingTitles.add(s.title.trim().toLowerCase());
      toAdd.push({
        id: uid("deliv"),
        title: s.title,
        category: s.category,
        dueDate: "",
        validated: Boolean(s.validated),
        validatedBy: null,
        validatedAt: null,
      });
    }
    if (toAdd.length === 0) {
      showToast(
        "Tous les livrables Drive / jalons sont déjà dans la fiche.",
        "info"
      );
      return;
    }
    const next = {
      ...fiche,
      deliverables: [...fiche.deliverables, ...toAdd],
    };
    setFiche(next);
    void persistFiche(next, {
      toastMessage: `${toAdd.length} livrable(s) importé(s) dans la fiche projet.`,
    });
  }

  const editTabs: Array<{ id: EditTab; label: string; badge?: string }> = [
    { id: "infos", label: "Infos & Brief" },
    {
      id: "deliverables",
      label: "Livrables & KPIs",
      badge:
        totalDeliverablesCount + fiche.kpis.length > 0
          ? String(totalDeliverablesCount + fiche.kpis.length)
          : undefined,
    },
    { id: "risks", label: "Risques & REX" },
    {
      id: "history",
      label: "Historique",
      badge: auditLogs.length > 0 ? String(auditLogs.length) : undefined,
    },
  ];

  return (
    <section
      data-testid="project-fiche-card"
      className="go-card overflow-hidden rounded-2xl"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-5 py-4 sm:px-6 dark:border-white/[0.06]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
            <ClipboardList className="h-4 w-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
                Fiche projet
              </h2>
              <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-300">
                CP {codeProjet}
              </span>
              {totalDeliverablesCount > 0 && (
                <span className="rounded-md bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {validatedDeliverablesCount}/{totalDeliverablesCount} livrables
                </span>
              )}
              {fiche.risks.trim().length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-3 w-3" />
                  Risques
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {expanded && canEdit && isDirty && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void persistFiche(fiche)}
              data-testid="fiche-save-btn"
              className="go-btn-primary go-tactile inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Enregistrement..." : "Enregistrer"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            data-testid="fiche-toggle-mode-btn"
            className="go-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:border-indigo-400/40 dark:hover:text-indigo-300"
          >
            {expanded ? (
              <>
                <X className="h-3.5 w-3.5" />
                Vue lisible
              </>
            ) : (
              <>
                <Pencil className="h-3.5 w-3.5" />
                Modifier la fiche
              </>
            )}
          </button>
        </div>
      </div>

      {/* CLEAN READABLE SUMMARY MODE (default) */}
      {!expanded && (
        <div className="space-y-5 p-5 sm:p-6">
          {/* 0. 3 INDICATEURS ESSENTIELS INTÉGRÉS DANS LA FICHE PROJET */}
          <div className="grid gap-3 sm:grid-cols-3">
            {/* Montant vendu (HT) */}
            <Link
              href="/budget"
              data-testid="cockpit-sold-budget-kpi"
              className="group flex flex-col justify-between rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-4 transition-colors hover:border-indigo-300 hover:bg-white dark:border-white/[0.07] dark:bg-white/[0.025] dark:hover:border-indigo-400/40 dark:hover:bg-white/[0.05]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    <Wallet className="h-3.5 w-3.5 text-indigo-500" />
                    Montant vendu (HT)
                  </span>
                  <span
                    data-testid="cockpit-budget-status-pill"
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      metrics.budgetStatusTone === "rose"
                        ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                        : metrics.budgetStatusTone === "amber"
                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : metrics.budgetStatusTone === "emerald"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-indigo-500/10 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300"
                    }`}
                  >
                    {metrics.budgetStatusLabel}
                  </span>
                </div>
                <p className="mt-3 font-mono text-2xl leading-none font-bold tracking-tight tabular-nums text-zinc-950 dark:text-white">
                  {metrics.budgetSoldHt > 0
                    ? formatEurCompact(metrics.budgetSoldHt)
                    : "—"}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-zinc-200/60 pt-2.5 text-[11px] text-zinc-500 dark:border-white/[0.06] dark:text-zinc-400">
                <span className="truncate">
                  {metrics.pendingInvoices > 0
                    ? `${metrics.pendingInvoices} facture${metrics.pendingInvoices > 1 ? "s" : ""} à valider`
                    : "Facturation à jour"}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-300" />
              </div>
            </Link>

            {/* Date de fin */}
            <Link
              href="/retroplanning"
              data-testid="cockpit-end-date-kpi"
              className="group flex flex-col justify-between rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-4 transition-colors hover:border-indigo-300 hover:bg-white dark:border-white/[0.07] dark:bg-white/[0.025] dark:hover:border-indigo-400/40 dark:hover:bg-white/[0.05]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    <CalendarClock className="h-3.5 w-3.5 text-sky-500" />
                    Date de fin
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      metrics.countdownTone === "rose"
                        ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                        : metrics.countdownTone === "amber"
                          ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          : metrics.countdownTone === "emerald"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : metrics.countdownTone === "indigo"
                              ? "bg-indigo-500/10 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300"
                              : "bg-zinc-200/70 text-zinc-600 dark:bg-white/[0.08] dark:text-zinc-300"
                    }`}
                  >
                    {metrics.countdownLabel}
                  </span>
                </div>
                <p className="mt-3 font-mono text-xl leading-none font-bold tracking-tight tabular-nums text-zinc-950 dark:text-white">
                  {metrics.endDateLabel}
                </p>
              </div>
              <div className="mt-3">
                {metrics.hasDates && (
                  <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/70 dark:bg-white/[0.08]">
                    <div
                      style={{ width: `${metrics.timeProgressPct}%` }}
                      className={`h-full rounded-full ${
                        metrics.countdownTone === "rose"
                          ? "bg-rose-500"
                          : metrics.countdownTone === "amber"
                            ? "bg-amber-500"
                            : metrics.countdownTone === "emerald"
                              ? "bg-emerald-500"
                              : "bg-indigo-500"
                      }`}
                    />
                  </div>
                )}
                <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="truncate tabular-nums">
                    Début : {metrics.startDateLabel}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-300" />
                </div>
              </div>
            </Link>

            {/* Avancement des tâches */}
            <Link
              href="/retroplanning"
              data-testid="cockpit-tasks-kpi"
              className="group flex flex-col justify-between rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-4 transition-colors hover:border-indigo-300 hover:bg-white dark:border-white/[0.07] dark:bg-white/[0.025] dark:hover:border-indigo-400/40 dark:hover:bg-white/[0.05]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    <ListChecks className="h-3.5 w-3.5 text-emerald-500" />
                    Avancement tâches
                  </span>
                  <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300">
                    {metrics.tasksPct}%
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <p className="font-mono text-2xl leading-none font-bold tracking-tight tabular-nums text-zinc-950 dark:text-white">
                    {metrics.doneTasks}
                  </p>
                  <span className="font-mono text-xs font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
                    / {metrics.totalTasks} terminées
                  </span>
                </div>
              </div>
              <div className="mt-3">
                <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/70 dark:bg-white/[0.08]">
                  <div
                    style={{ width: `${metrics.tasksPct}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span
                    className={
                      metrics.lateTasksCount > 0
                        ? "font-semibold text-rose-600 dark:text-rose-400"
                        : ""
                    }
                  >
                    {metrics.lateTasksCount > 0
                      ? `${metrics.lateTasksCount} en retard`
                      : "Dans les temps"}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-300" />
                </div>
              </div>
            </Link>
          </div>

          {/* 1. Clients & Intermédiaires */}
          <div className="space-y-2">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
              <Building2 className="h-3.5 w-3.5 text-indigo-500" />
              Client(s) &amp; Intermédiaire
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {fiche.clients.map((client) => {
                const safeUrl = normalizeWebsiteUrl(client.websiteUrl);
                return (
                  <div
                    key={client.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-3.5 py-2.5 text-xs dark:border-white/[0.06] dark:bg-white/[0.025]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-zinc-900 dark:text-white">
                        {client.name || "Client sans nom"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {client.role === "AGENCE_INTERMEDIAIRE"
                          ? "Agence / Client direct"
                          : client.role === "PARTENAIRE"
                            ? "Partenaire"
                            : "Client final"}
                      </p>
                    </div>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex max-w-[160px] items-center gap-1 truncate rounded-lg bg-indigo-500/10 px-2.5 py-1 font-mono text-[11px] font-medium text-indigo-700 hover:bg-indigo-500/20 dark:bg-indigo-400/15 dark:text-indigo-300"
                      >
                        <Globe className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          {formatWebsiteDisplay(client.websiteUrl)}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Brief du projet (aéré & lisible) */}
          <div className="space-y-2 border-t border-zinc-100 pt-4 dark:border-white/[0.06]">
            <div className="flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
                <FileText className="h-3.5 w-3.5 text-sky-500" />
                Brief &amp; Contexte
              </p>
              {canEdit && !fiche.brief.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("infos");
                    setExpanded(true);
                  }}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  + Rédiger le brief
                </button>
              )}
            </div>
            <p className="whitespace-pre-line text-[13px] leading-relaxed text-zinc-700 dark:text-zinc-200">
              {fiche.brief.trim()
                ? fiche.brief.trim()
                : "Aucun brief renseigné pour l'instant. Cliquez sur « Modifier la fiche » pour préciser les objectifs, livrables et dates clés."}
            </p>
          </div>

          {/* 3. Livrables & KPIs clés (lecture directe + coche rapide) */}
          <div className="grid gap-4 border-t border-zinc-100 pt-4 sm:grid-cols-2 dark:border-white/[0.06]">
            {/* Livrables */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
                  <PackageCheck className="h-3.5 w-3.5 text-emerald-500" />
                  Livrables ({validatedDeliverablesCount}/
                  {totalDeliverablesCount})
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("deliverables");
                      setExpanded(true);
                    }}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Gérer
                  </button>
                )}
              </div>

              {fiche.deliverables.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-200 px-3 py-3 text-xs text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400">
                  Aucun livrable listé.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {fiche.deliverables.slice(0, 4).map((deliv) => (
                    <button
                      key={deliv.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleToggleDeliverable(deliv.id)}
                      className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                        deliv.validated
                          ? "border-emerald-500/25 bg-emerald-500/[0.05] text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-500/[0.08] dark:text-emerald-200"
                          : "border-zinc-200/70 bg-zinc-50/70 text-zinc-800 hover:border-indigo-300 dark:border-white/[0.06] dark:bg-white/[0.025] dark:text-zinc-100"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          deliv.validated
                            ? "border-emerald-500 bg-emerald-500 text-white"
                            : "border-zinc-300 bg-white text-transparent dark:border-zinc-600 dark:bg-zinc-900"
                        }`}
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {deliv.title}
                      </span>
                    </button>
                  ))}
                  {fiche.deliverables.length > 4 && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("deliverables");
                        setExpanded(true);
                      }}
                      className="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Voir les {fiche.deliverables.length - 4} autres livrables →
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* KPIs attendus */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
                  <Target className="h-3.5 w-3.5 text-indigo-500" />
                  KPIs attendus ({achievedKpisCount}/{fiche.kpis.length})
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("deliverables");
                      setExpanded(true);
                    }}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Gérer
                  </button>
                )}
              </div>

              {fiche.kpis.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-200 px-3 py-3 text-xs text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400">
                  Aucun objectif KPI défini.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {fiche.kpis.slice(0, 4).map((kpi) => (
                    <button
                      key={kpi.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleToggleKpi(kpi.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-3 py-2 text-left text-xs transition-colors hover:border-indigo-300 dark:border-white/[0.06] dark:bg-white/[0.025]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            kpi.achieved
                              ? "border-emerald-500 bg-emerald-500 text-white"
                              : "border-zinc-300 bg-white text-transparent dark:border-zinc-600 dark:bg-zinc-900"
                          }`}
                        >
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                        <span className="truncate font-medium text-zinc-800 dark:text-zinc-100">
                          {kpi.label}
                        </span>
                      </span>
                      {kpi.target && (
                        <span className="shrink-0 rounded-md bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300">
                          {kpi.target}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 4. Risques (affiché uniquement si renseigné pour éviter le bruit) */}
          {fiche.risks.trim().length > 0 && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-50/60 p-3.5 dark:border-amber-400/20 dark:bg-amber-500/[0.07]">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-amber-800 uppercase dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                Points de vigilance / Risques
              </p>
              <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-amber-950 dark:text-amber-100">
                {fiche.risks.trim()}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TABBED FULL EDIT MODE (clean & structured, never a giant vertical wall) */}
      {expanded && (
        <div
          data-testid="project-fiche-full-view"
          className="space-y-5 bg-zinc-50/40 p-5 sm:p-6 dark:bg-white/[0.015]"
        >
          {/* Segmented Edit Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white p-1 dark:border-white/[0.08] dark:bg-[#111216]">
            {editTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === tab.id
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
                }`}
              >
                {tab.label}
                {tab.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                      activeTab === tab.id
                        ? "bg-white/20 text-white"
                        : "bg-zinc-100 text-zinc-600 dark:bg-white/[0.08] dark:text-zinc-300"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* TAB 1: Infos, Clients, Dates & Brief */}
          {activeTab === "infos" && (
            <div className="space-y-5">
              {/* Dates clés (Début & Fin — mise en avant!) */}
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#111216]">
                <h3 className="mb-3 flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white">
                  <Calendar className="h-4 w-4 text-indigo-500" />
                  Dates clés du projet
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Date de début
                    </label>
                    <input
                      type="date"
                      disabled={!canEdit}
                      value={fiche.startDate}
                      onChange={(e) =>
                        setFiche((prev) => ({
                          ...prev,
                          startDate: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                      Date de fin du projet (importante)
                    </label>
                    <input
                      type="date"
                      disabled={!canEdit}
                      value={fiche.endDate}
                      onChange={(e) =>
                        setFiche((prev) => ({
                          ...prev,
                          endDate: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-indigo-300/80 bg-indigo-50/30 px-3 py-2 font-mono text-xs font-semibold text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-indigo-400/35 dark:bg-indigo-500/[0.08] dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Clients */}
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#111216]">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-zinc-900 dark:text-white">
                    Clients &amp; Agences intermédiaires
                  </h3>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={handleAddClient}
                      className="go-tactile inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
                    >
                      <Plus className="h-3 w-3" />
                      Ajouter
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {fiche.clients.map((client) => (
                    <div
                      key={client.id}
                      className="grid gap-2 sm:grid-cols-12"
                    >
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={client.name}
                        onChange={(e) =>
                          handleUpdateClient(client.id, { name: e.target.value })
                        }
                        placeholder="Nom du client ou agence..."
                        className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 text-xs font-medium text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none sm:col-span-4 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-white"
                      />
                      <select
                        aria-label="Rôle du client"
                        disabled={!canEdit}
                        value={client.role}
                        onChange={(e) =>
                          handleUpdateClient(client.id, {
                            role: e.target.value as ProjectClientRole,
                          })
                        }
                        className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5 text-xs text-zinc-700 focus:border-indigo-500 focus:outline-none sm:col-span-3 dark:border-white/[0.09] dark:bg-[#171920] dark:text-zinc-200"
                      >
                        {(
                          Object.entries(CLIENT_ROLE_LABELS) as Array<
                            [ProjectClientRole, string]
                          >
                        ).map(([roleKey, roleLabel]) => (
                          <option key={roleKey} value={roleKey}>
                            {roleLabel}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1.5 sm:col-span-5">
                        <input
                          type="url"
                          disabled={!canEdit}
                          value={client.websiteUrl}
                          onChange={(e) =>
                            handleUpdateClient(client.id, {
                              websiteUrl: e.target.value,
                            })
                          }
                          placeholder="https://site-client.com"
                          className="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-white"
                        />
                        {canEdit && fiche.clients.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveClient(client.id)}
                            aria-label={`Retirer ${client.name}`}
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Brief */}
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#111216]">
                <label
                  htmlFor="fiche-brief-textarea"
                  className="mb-2 flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white"
                >
                  <FileText className="h-3.5 w-3.5 text-sky-500" />
                  Brief concis du projet
                </label>
                <textarea
                  id="fiche-brief-textarea"
                  rows={5}
                  disabled={!canEdit}
                  value={fiche.brief}
                  onChange={(e) =>
                    setFiche((prev) => ({ ...prev, brief: e.target.value }))
                  }
                  placeholder="Contexte, objectif business du client, dispositif créatif / gaming / influence, cible prioritaire et messages clés..."
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-white dark:placeholder:text-zinc-500"
                />
              </div>
            </div>
          )}

          {/* TAB 2: Livrables & KPIs */}
          {activeTab === "deliverables" && (
            <div className="space-y-5">
              {/* Livrables */}
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#111216]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PackageCheck className="h-4 w-4 text-emerald-500" />
                    <h3 className="text-xs font-bold text-zinc-900 dark:text-white">
                      Livrables &amp; validations
                    </h3>
                    <span className="rounded-md bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {validatedDeliverablesCount} / {totalDeliverablesCount}
                    </span>
                  </div>
                  {canEdit && suggestedDeliverables.length > 0 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleImportSuggestedDeliverables}
                      className="go-tactile inline-flex items-center gap-1.5 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Pré-remplir depuis Drive / Jalons
                    </button>
                  )}
                </div>

                {fiche.deliverables.length === 0 ? (
                  <p className="mb-3 rounded-xl border border-dashed border-zinc-200 px-3 py-4 text-center text-xs text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400">
                    Aucun livrable listé pour le moment.
                  </p>
                ) : (
                  <div className="mb-3 space-y-2">
                    {fiche.deliverables.map((deliv) => (
                      <div
                        key={deliv.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                          deliv.validated
                            ? "border-emerald-500/25 bg-emerald-500/[0.05] dark:border-emerald-400/25 dark:bg-emerald-500/[0.08]"
                            : "border-zinc-200/70 bg-zinc-50/70 dark:border-white/[0.06] dark:bg-white/[0.025]"
                        }`}
                      >
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => handleToggleDeliverable(deliv.id)}
                          className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              deliv.validated
                                ? "border-emerald-500 bg-emerald-500 text-white"
                                : "border-zinc-300 bg-white text-transparent dark:border-zinc-600 dark:bg-zinc-900"
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-zinc-900 dark:text-white">
                              {deliv.title}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                              {deliv.category ? `${deliv.category} · ` : ""}
                              {deliv.validated
                                ? `Validé${deliv.validatedBy ? ` par ${deliv.validatedBy}` : ""}`
                                : "À valider"}
                            </p>
                          </div>
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDeliverable(deliv.id)}
                            aria-label={`Supprimer livrable ${deliv.title}`}
                            className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {canEdit && (
                  <form
                    onSubmit={handleAddDeliverable}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={newDelivTitle}
                      onChange={(e) => setNewDelivTitle(e.target.value)}
                      placeholder="Nouveau livrable (ex : Map UEFN, Kit Com, Trailer…)"
                      className="min-w-[180px] flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-white"
                    />
                    <input
                      type="text"
                      value={newDelivCat}
                      onChange={(e) => setNewDelivCat(e.target.value)}
                      placeholder="Catégorie"
                      className="w-36 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={!newDelivTitle.trim() || saving}
                      className="go-btn-primary go-tactile inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Ajouter
                    </button>
                  </form>
                )}
              </div>

              {/* KPIs attendus */}
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#111216]">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white">
                    <Target className="h-3.5 w-3.5 text-indigo-500" />
                    KPIs attendus ({fiche.kpis.length})
                  </h3>
                  {fiche.kpis.length > 0 && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {achievedKpisCount}/{fiche.kpis.length} atteints
                    </span>
                  )}
                </div>

                {fiche.kpis.length > 0 && (
                  <div className="mb-3 space-y-1.5">
                    {fiche.kpis.map((kpi) => (
                      <div
                        key={kpi.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-3 py-2 text-xs dark:border-white/[0.06] dark:bg-white/[0.03]"
                      >
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => handleToggleKpi(kpi.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              kpi.achieved
                                ? "border-emerald-500 bg-emerald-500 text-white"
                                : "border-zinc-300 bg-white text-transparent dark:border-zinc-600 dark:bg-zinc-900"
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                          <span className="truncate font-semibold text-zinc-900 dark:text-white">
                            {kpi.label}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-2">
                          {kpi.target && (
                            <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300">
                              {kpi.target}
                            </span>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleRemoveKpi(kpi.id)}
                              aria-label={`Supprimer KPI ${kpi.label}`}
                              className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {canEdit && (
                  <form
                    onSubmit={handleAddKpi}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={newKpiLabel}
                      onChange={(e) => setNewKpiLabel(e.target.value)}
                      placeholder="Indicateur (ex : Vues Influence)"
                      className="min-w-[160px] flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-white"
                    />
                    <input
                      type="text"
                      value={newKpiTarget}
                      onChange={(e) => setNewKpiTarget(e.target.value)}
                      placeholder="Cible (ex : 500k)"
                      className="w-32 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={!newKpiLabel.trim() || saving}
                      className="go-btn-primary go-tactile inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Ajouter
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: Risques, Opportunités & REX */}
          {activeTab === "risks" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-500/25 bg-white p-4 dark:border-amber-400/20 dark:bg-[#111216]">
                <label
                  htmlFor="fiche-risks-textarea"
                  className="mb-2 flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300"
                >
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Risques identifiés
                </label>
                <textarea
                  id="fiche-risks-textarea"
                  rows={3}
                  disabled={!canEdit}
                  value={fiche.risks}
                  onChange={(e) =>
                    setFiche((prev) => ({ ...prev, risks: e.target.value }))
                  }
                  placeholder="Délais de validation juridique, disponibilité talent, dépendance technique..."
                  className="w-full rounded-xl border border-zinc-200 bg-amber-50/30 p-3 text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-amber-500/[0.05] dark:text-white"
                />
              </div>

              <div className="rounded-2xl border border-emerald-500/25 bg-white p-4 dark:border-emerald-400/20 dark:bg-[#111216]">
                <label
                  htmlFor="fiche-opportunities-textarea"
                  className="mb-2 flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300"
                >
                  <Lightbulb className="h-4 w-4 text-emerald-500" />
                  Opportunités
                </label>
                <textarea
                  id="fiche-opportunities-textarea"
                  rows={3}
                  disabled={!canEdit}
                  value={fiche.opportunities}
                  onChange={(e) =>
                    setFiche((prev) => ({
                      ...prev,
                      opportunities: e.target.value,
                    }))
                  }
                  placeholder="Upsells potentiels, saison 2, activation influence complémentaire..."
                  className="w-full rounded-xl border border-zinc-200 bg-emerald-50/30 p-3 text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-emerald-500/[0.05] dark:text-white"
                />
              </div>

              <div className="rounded-2xl border border-violet-500/25 bg-white p-4 dark:border-violet-400/20 dark:bg-[#111216]">
                <label
                  htmlFor="fiche-rex-textarea"
                  className="mb-2 flex items-center gap-2 text-xs font-bold text-violet-800 dark:text-violet-300"
                >
                  <BookOpenCheck className="h-4 w-4 text-violet-500" />
                  REX (fin de projet)
                </label>
                <textarea
                  id="fiche-rex-textarea"
                  rows={3}
                  disabled={!canEdit}
                  value={fiche.rex}
                  onChange={(e) =>
                    setFiche((prev) => ({ ...prev, rex: e.target.value }))
                  }
                  placeholder="Retour d'expérience à la clôture : réussites, points d'amélioration..."
                  className="w-full rounded-xl border border-zinc-200 bg-violet-50/30 p-3 text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-violet-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-violet-500/[0.05] dark:text-white"
                />
              </div>
            </div>
          )}

          {/* TAB 4: Historique */}
          {activeTab === "history" && (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[#111216]">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white">
                <History className="h-3.5 w-3.5 text-indigo-500" />
                Modifications récentes
              </h3>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Aucune modification enregistrée sur ce projet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {auditLogs.slice(0, 8).map((log) => {
                    const label =
                      log.action === "PROJECT_FICHE_UPDATED"
                        ? formatAuditDetailsFr(log.action, log.detailsJson)
                        : formatAuditActionFr(log.action);
                    return (
                      <div
                        key={log.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-white/[0.03]"
                      >
                        <span className="min-w-0 truncate text-zinc-700 dark:text-zinc-300">
                          <strong className="font-semibold text-zinc-900 dark:text-white">
                            {formatActorLabel(log.actor)}
                          </strong>{" "}
                          · {label}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                          {formatShortDateTime(log.createdAt)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Save Bar */}
          {canEdit && (
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-zinc-200/70 pt-4 dark:border-white/[0.08]">
              {isDirty && (
                <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  Modifications non enregistrées
                </span>
              )}
              <button
                type="button"
                disabled={saving || !isDirty}
                onClick={() => void persistFiche(fiche)}
                className="go-btn-primary go-tactile inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-45"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Enregistrement..." : "Enregistrer la fiche"}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
