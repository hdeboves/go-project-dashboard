"use client";

import {
  AlertTriangle,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  PieChart,
  Receipt,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sparkles,
  Table2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useShell } from "@/components/ShellContext";
import { BudgetTable } from "@/components/budget/BudgetTable";
import { CategoryChart } from "@/components/budget/CategoryChart";
import { InvoicePipelinePanel } from "@/components/budget/InvoicePipelinePanel";
import { QuotesPanel } from "@/components/budget/QuotesPanel";
import { BudgetTemplateEditor } from "@/components/templates/BudgetTemplateEditor";
import {
  type BudgetDataDto,
  type InvoiceDto,
  type QuoteDto,
  formatEur,
} from "@/components/budget/types";
import { Badge, Button, Tabs } from "@/components/ui";
import { WorkspaceSmartChip } from "@/components/workspace/WorkspaceSmartChip";
import { toCents } from "@/lib/budget/calculator";
import {
  PROJECT_CATEGORY_META,
  normalizeProjectCategory,
  type ProjectCategory,
} from "@/lib/templates/project-templates";
import { fetchWithDedup, getTabCache } from "@/lib/client/tab-cache";
import { showToast } from "@/lib/toast";

const PROD_BUDGET_SHEET_ID = "1QUSOShHJmAlch3kP5F0RIf5txwyQ7Y6wf20A0jgCtMw";

type BudgetTab = "overview" | "table" | "quotes" | "invoices" | "template";

export function BudgetDashboardClient() {
  const { status: shellStatus, refreshShell } = useShell();
  const searchParams = useSearchParams();
  const queryProjectId = searchParams.get("projectId");
  const queryTab = searchParams.get("tab");
  const queryOverruns = searchParams.get("overruns") === "1";

  const resolvedProject =
    (queryProjectId
      ? shellStatus?.projects.find((p) => p.id === queryProjectId)
      : null) ??
    shellStatus?.activeProject ??
    null;

  const projectId = queryProjectId || shellStatus?.activeProjectId || null;
  const projectLabel = resolvedProject
    ? `${resolvedProject.client} — ${resolvedProject.nomJeu} (CP ${resolvedProject.codeProjet})`
    : "";
  const projectCode = resolvedProject?.codeProjet ?? "000000";
  const initialCategory = normalizeProjectCategory(resolvedProject?.category);
  const [overrideCategory, setOverrideCategory] =
    useState<ProjectCategory | null>(null);
  const projectCategory = overrideCategory ?? initialCategory;

  const [budget, setBudget] = useState<BudgetDataDto | null>(null);
  const [invoices, setInvoices] = useState<InvoiceDto[]>([]);
  const [quotes, setQuotes] = useState<QuoteDto[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [setupRequiredMessage, setSetupRequiredMessage] = useState<
    string | null
  >(null);
  const [cpConflictAlert, setCpConflictAlert] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<BudgetTab>(
    queryTab === "invoices"
      ? "invoices"
      : queryTab === "quotes"
        ? "quotes"
        : queryTab === "template"
          ? "template"
          : queryTab === "table" || queryOverruns
            ? "table"
            : "overview"
  );
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [overrunsOnly, setOverrunsOnly] = useState(queryOverruns);
  const autoOpenedBlankTableRef = useRef<string | null>(null);

  const prevTargetIdRef = useRef<string | null>(projectId);
  const querySyncKey = `${queryTab ?? ""}|${queryOverruns ? "1" : "0"}`;
  const [lastQuerySyncKey, setLastQuerySyncKey] = useState(querySyncKey);
  if (lastQuerySyncKey !== querySyncKey) {
    setLastQuerySyncKey(querySyncKey);
    if (queryTab === "invoices") {
      setActiveTab("invoices");
    } else if (queryTab === "quotes") {
      setActiveTab("quotes");
    } else if (queryTab === "template") {
      setActiveTab("template");
    } else if (queryTab === "table" || queryOverruns) {
      setActiveTab("table");
      if (queryOverruns) setOverrunsOnly(true);
    } else {
      setActiveTab("overview");
      setOverrunsOnly(false);
    }
  }

  const loadData = useCallback(
    async (forceRefresh = true) => {
      if (!projectId) {
        setBudget(null);
        setInvoices([]);
        setQuotes([]);
        setLoading(false);
        return;
      }

      if (prevTargetIdRef.current !== projectId) {
        prevTargetIdRef.current = projectId;
        setOverrideCategory(null);
        setWarnings([]);
        setCpConflictAlert(null);
        setSetupRequiredMessage(null);
        setActionError(null);
        setSelectedCategory(null);
        setOverrunsOnly(false);
      }

      const cacheKey = `budget:${projectId}`;
      type BudgetTabBundle = {
        budget: BudgetDataDto;
        invoices: InvoiceDto[];
        quotes: QuoteDto[];
      };

      const cached = !forceRefresh
        ? getTabCache<BudgetTabBundle>(cacheKey)
        : null;
      if (cached) {
        setBudget(cached.budget);
        setInvoices(cached.invoices);
        setQuotes(cached.quotes);
        setLoading(false);
      }

      try {
        const fresh = await fetchWithDedup<BudgetTabBundle>(
          cacheKey,
          async () => {
            const [budgetRes, invoicesRes, quotesRes] = await Promise.all([
              fetch(`/api/projects/${projectId}/budget`, { cache: "no-store" }),
              fetch(`/api/projects/${projectId}/invoices`, {
                cache: "no-store",
              }),
              fetch(`/api/projects/${projectId}/quotes`, { cache: "no-store" }),
            ]);
            if (!budgetRes.ok) return null;
            const bData = (await budgetRes.json()) as BudgetDataDto;
            const iData = invoicesRes.ok
              ? ((await invoicesRes.json()) as { invoices?: InvoiceDto[] })
              : { invoices: [] };
            const qData = quotesRes.ok
              ? ((await quotesRes.json()) as { quotes?: QuoteDto[] })
              : { quotes: [] };
            return {
              budget: bData,
              invoices: iData.invoices ?? [],
              quotes: qData.quotes ?? [],
            };
          },
          { force: forceRefresh }
        );

      if (fresh) {
        const bData = fresh.budget;
        setBudget(bData);
        if (bData.warnings && bData.warnings.length > 0) {
          setWarnings(bData.warnings);
        }
        // Smart UX: if a project has blank budget lines (all 0 €) and no tab was forced, open Table directly
        if (
          !queryTab &&
          !queryOverruns &&
          autoOpenedBlankTableRef.current !== projectId &&
          bData.lines.length > 0 &&
          bData.summary.soldTotalHt === 0 &&
          bData.summary.preOpTotalHt === 0 &&
          bData.summary.postOpTotalHt === 0
        ) {
          autoOpenedBlankTableRef.current = projectId;
          setActiveTab("table");
        }
        setInvoices(fresh.invoices);
        setQuotes(fresh.quotes);
      }
    } finally {
      setLoading(false);
    }
  }, [projectId, queryTab, queryOverruns]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadData(false);
    };
    void init();
    const handler = () => void loadData(true);
    window.addEventListener("go:shell-refresh", handler);
    return () => {
      active = false;
      window.removeEventListener("go:shell-refresh", handler);
    };
  }, [loadData]);

  function handleApiError(
    status: number,
    payload: { error?: string; code?: string }
  ) {
    if (status === 412) {
      setSetupRequiredMessage(
        payload.error ??
          "Connectez Google Workspace et votre clé IA dans Paramètres."
      );
      return;
    }
    setActionError(payload.error ?? "Une erreur est survenue.");
  }

  async function handleXlsxUpload(file: File) {
    if (!projectId) return;
    setImporting(true);
    setActionError(null);
    setSetupRequiredMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/projects/${projectId}/budget/import`, {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as BudgetDataDto & {
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      setWarnings(json.warnings ?? []);
      setBudget(json);
      await loadData();
      showToast("Budget Excel importé avec succès.");
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
    } finally {
      setImporting(false);
    }
  }

  async function handleCopyProdBudget() {
    if (!projectId) return;
    setImporting(true);
    setActionError(null);
    setSetupRequiredMessage(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/budget/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceSheetId: PROD_BUDGET_SHEET_ID }),
      });
      const json = (await res.json()) as BudgetDataDto & {
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      setWarnings(json.warnings ?? []);
      setBudget(json);
      showToast("Budget modèle copié et prêt à l'emploi.");
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
    } finally {
      setImporting(false);
    }
  }

  async function handleApplyBlankCategoryTemplate(
    cat: ProjectCategory,
    replaceExisting = true
  ) {
    if (!projectId) return;
    setImporting(true);
    setActionError(null);
    setSetupRequiredMessage(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/budget/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "apply_blank_template",
          category: cat,
          replaceExisting,
        }),
      });
      const json = (await res.json()) as BudgetDataDto & {
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      setOverrideCategory(cat);
      setBudget(json);
      setActiveTab("table");
      showToast(
        `Modèle budget vierge « ${PROJECT_CATEGORY_META[cat].label} » appliqué (montants à 0 €).`
      );
      await refreshShell();
    } finally {
      setImporting(false);
    }
  }

  async function handleSmartSync(
    forceDirection: "auto" | "pull" | "push" = "auto"
  ) {
    if (!projectId) return;
    setSyncing(true);
    setActionError(null);
    setSetupRequiredMessage(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/budget/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "smart_sync", forceDirection }),
      });
      const json = (await res.json()) as BudgetDataDto & {
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        handleApiError(res.status, json);
        return;
      }
      setWarnings(json.warnings ?? []);
      setBudget(json);
      await loadData();
      showToast(
        json.syncResult?.reason ?? "Budget synchronisé avec Google Sheets."
      );
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
    } finally {
      setSyncing(false);
    }
  }

  const blockedInvoices = invoices.filter(
    (inv) => inv.cpConflict || inv.status === "CONFLICT_BLOCKED"
  );
  const hasCpConflict = blockedInvoices.length > 0 || Boolean(cpConflictAlert);
  const conflictingCpsDisplay = Array.from(
    new Set(
      blockedInvoices
        .map((i) => i.detectedCodeProjet)
        .filter((cp): cp is string => Boolean(cp))
    )
  ).join(", ");

  if (loading && !budget) {
    return (
      <div className="mx-auto max-w-6xl py-16 text-center text-sm text-slate-500 dark:text-slate-400">
        Chargement de votre budget...
      </div>
    );
  }

  if (!projectId) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200/80 bg-white p-10 text-center shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <FileSpreadsheet className="mx-auto mb-3 h-10 w-10 text-indigo-600 dark:text-indigo-400" />
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          Aucun projet sélectionné
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Ouvrez ou créez un projet pour suivre son budget et ses factures.
        </p>
        <Link
          href="/projects"
          className="go-tactile mt-5 inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          Voir mes projets
        </Link>
      </div>
    );
  }

  const summary = budget?.summary;
  const alerts = budget?.alerts ?? [];
  const preOpCents = toCents(summary?.preOpTotalHt ?? 0);
  const postOpCents = toCents(summary?.postOpTotalHt ?? 0);
  const rawConsumedPct =
    preOpCents > 0 ? Math.round((postOpCents / preOpCents) * 100) : 0;
  const isSettled100 = preOpCents > 0 && postOpCents === preOpCents;
  const isOverrunStrict =
    preOpCents > 0 ? postOpCents > preOpCents : postOpCents > 0;
  const isVigilance90 =
    preOpCents > 0 &&
    !isOverrunStrict &&
    !isSettled100 &&
    postOpCents * 10 >= preOpCents * 9;
  const consumedDisplayPct = isOverrunStrict
    ? Math.max(101, rawConsumedPct)
    : isSettled100
      ? 100
      : isVigilance90
        ? Math.min(99, Math.max(90, rawConsumedPct))
        : Math.min(89, Math.max(0, rawConsumedPct));

  const pendingInvoicesCount = invoices.filter(
    (inv) => inv.status === "PENDING_VALIDATION" || inv.cpConflict
  ).length;

  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      {/* Header with Google Sheets 01.1 Smart Chip & HT Guarantee */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
              Budget
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${PROJECT_CATEGORY_META[projectCategory].badgeClass}`}
            >
              {PROJECT_CATEGORY_META[projectCategory].label}
            </span>
            <Badge tone="neutral">100 % HT (zéro TVA)</Badge>
            {budget?.budgetSheetId && (
              <WorkspaceSmartChip
                app="sheets"
                label="Sheet 01.1"
                status={
                  budget.syncMeta?.hasPendingLocalChanges
                    ? "Modifs locales"
                    : "Synchronisé"
                }
                tone={
                  budget.syncMeta?.hasPendingLocalChanges ? "warning" : "success"
                }
                href={`https://docs.google.com/spreadsheets/d/${budget.budgetSheetId}/edit`}
                meta={{
                  title: "Google Sheets Budget (01.1)",
                  description:
                    "Tableau source Pre-Op / Engagé / Post-Op. La synchronisation bidirectionnelle détecte automatiquement le côté le plus récent.",
                  policyNote: "100 % HT · Seuils 90 % / > 100 %",
                }}
              />
            )}
          </div>
          {projectLabel && (
            <p className="mt-1 text-sm text-[var(--go-muted)]">
              {projectLabel}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={budget?.syncMeta?.hasPendingLocalChanges ? "tonal" : "secondary"}
            size="md"
            disabled={syncing || importing}
            onClick={() => void handleSmartSync("auto")}
            data-testid="budget-smart-sync-btn"
            title="Synchronise le tableur du site avec le Google Sheet du budget sur le Drive : détecte automatiquement lequel des deux a reçu les dernières modifications et met l'autre à jour."
            icon={
              <RefreshCw
                className={`h-3.5 w-3.5 text-[var(--go-primary)] ${
                  syncing ? "animate-spin" : ""
                }`}
                aria-hidden="true"
              />
            }
          >
            {syncing ? "Synchro..." : "Synchroniser"}
          </Button>

          {budget?.budgetSheetId && (
            <a
              href={`https://docs.google.com/spreadsheets/d/${budget.budgetSheetId}/edit`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-2 text-xs font-semibold text-[var(--go-text-secondary)] transition-colors hover:bg-[var(--go-surface-subtle)] hover:text-[var(--go-text)] sm:min-h-9"
            >
              <span>Ouvrir le Sheet</span>
              <ExternalLink className="h-3.5 w-3.5 text-[var(--go-muted)]" aria-hidden="true" />
            </a>
          )}

          <label className="go-tactile inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)] focus-within:ring-2 focus-within:ring-[var(--go-primary)] focus-within:ring-offset-1 sm:min-h-9">
            <Upload className="h-3.5 w-3.5 text-[var(--go-primary)]" aria-hidden="true" />
            <span>
              {importing ? "Import..." : "Importer un fichier Excel"}
            </span>
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              disabled={importing}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleXlsxUpload(file);
                  e.target.value = "";
                }
              }}
            />
          </label>

          <Button
            variant="primary"
            size="md"
            onClick={() => setActiveTab("invoices")}
            icon={<Receipt className="h-4 w-4" aria-hidden="true" />}
          >
            Ajouter une facture
          </Button>
        </div>
      </div>

      {/* Banners */}
      {setupRequiredMessage && (
        <div
          role="alert"
          data-testid="setup-required-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-5 py-3.5 text-xs text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:text-indigo-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span>{setupRequiredMessage}</span>
          </div>
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
          >
            <Settings className="h-3.5 w-3.5" />
            Paramètres
          </Link>
        </div>
      )}

      {hasCpConflict && (
        <div
          role="alert"
          data-testid="cp-conflict-banner"
          className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <div>
            <p className="font-semibold">
              Facture bloquée : numéro de projet différent
            </p>
            <p className="mt-0.5 text-rose-700 dark:text-rose-300">
              {cpConflictAlert ??
                `${blockedInvoices.length} facture(s) bloquée(s) (${conflictingCpsDisplay || "autre projet"}).`}
            </p>
          </div>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
          {warnings.map((w, idx) => (
            <p key={idx}>• {w}</p>
          ))}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {actionError}
        </div>
      )}

      {/* Radar Factures Manquantes (FNP — Devis acceptés non soldés) */}
      {budget?.fnpAlerts && budget.fnpAlerts.length > 0 && (
        <div
          data-testid="fnp-radar-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-5 py-3.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-semibold">
                Radar Factures à recevoir (FNP) : {budget.fnpAlerts.length} devis
                accepté(s) avec{" "}
                <span className="font-mono font-bold">
                  {formatEur(
                    budget.fnpAlerts.reduce((s, a) => s + a.remainingHt, 0)
                  )}{" "}
                  HT
                </span>{" "}
                non facturés
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800 dark:text-amber-200">
                {budget.fnpAlerts
                  .slice(0, 3)
                  .map(
                    (a) => `${a.vendorName} (${a.quoteNumber} : reste ${formatEur(a.remainingHt)})`
                  )
                  .join(" · ")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("quotes")}
              className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200"
            >
              Voir les devis
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("invoices")}
              className="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
            >
              Déposer une facture
            </button>
          </div>
        </div>
      )}

      {/* Unified Pennylane / Stripe Financial Strip (1 sleek card instead of 4 competing boxes) */}
      {summary && (
        <section className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-800 sm:grid-cols-2 lg:grid-cols-4">
          <div className="bg-white p-5 dark:bg-[#111827]">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Prix de vente HT
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
              {formatEur(summary.soldTotalHt)}
            </p>
            <p className="mt-1.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              Marge brute {summary.grossMarginPct.toFixed(1)}%
            </p>
          </div>

          <div className="bg-white p-5 dark:bg-[#111827]">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Coût réel pré-op
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
              {formatEur(summary.preOpTotalHt)}
            </p>
            <p className="mt-1.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              Ext {formatEur(summary.preOpExternalHt)} · Int{" "}
              {formatEur(summary.preOpRhHt)}
              {summary.preOpAmortHt > 0
                ? ` · Amort ${formatEur(summary.preOpAmortHt)}`
                : ""}
            </p>
          </div>

          <div className="bg-[var(--go-surface)] p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[var(--go-muted)]">
                Coût réel post-op
              </p>
              <span
                data-testid="budget-kpi-status-pill"
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                  isOverrunStrict
                    ? "bg-[var(--go-danger-container)] text-[var(--go-danger)]"
                    : isSettled100
                      ? "bg-[var(--go-success-container)] text-[var(--go-success)]"
                      : isVigilance90
                        ? "bg-[var(--go-warning-container)] text-[var(--go-warning)]"
                        : "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                }`}
              >
                {isSettled100
                  ? "Soldé 100 %"
                  : isOverrunStrict
                    ? `Dépassement (${consumedDisplayPct}%)`
                    : isVigilance90
                      ? `Vigilance ${consumedDisplayPct}%`
                      : `${consumedDisplayPct}%`}
              </span>
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--go-text)]">
              {formatEur(summary.postOpTotalHt)}
            </p>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--go-surface-subtle)]">
              <div
                style={{ width: `${Math.min(100, consumedDisplayPct)}%` }}
                className={`h-full rounded-full transition-[width] duration-300 ease-out-quint ${
                  isOverrunStrict
                    ? "bg-[var(--go-danger)]"
                    : isSettled100
                      ? "bg-[var(--go-success)]"
                      : isVigilance90
                        ? "bg-[var(--go-warning)]"
                        : "bg-[var(--go-primary)]"
                }`}
              />
            </div>
          </div>

          <div className="bg-white p-5 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Marge à terminaison
              </p>
              {summary.soldTotalHt > 0 &&
                (() => {
                  const fcPct =
                    summary.forecastMarginPct ?? summary.plannedMarginPct;
                  const deltaFc = fcPct - summary.plannedMarginPct;
                  return (
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        deltaFc >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {deltaFc >= 0 ? "+" : ""}
                      {deltaFc.toFixed(1)} pts
                    </span>
                  );
                })()}
            </div>
            <p
              className={`mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums ${
                summary.soldTotalHt === 0
                  ? "text-slate-500 dark:text-slate-400"
                  : (summary.forecastMarginHt ?? summary.plannedMarginHt) >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {summary.soldTotalHt === 0
                ? "—"
                : `${(summary.forecastMarginPct ?? summary.plannedMarginPct).toFixed(1)}%`}
            </p>
            <p className="mt-1.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {summary.soldTotalHt === 0
                ? "Non chiffré"
                : `${formatEur(summary.forecastMarginHt ?? summary.plannedMarginHt)} (prévu ${summary.plannedMarginPct.toFixed(1)}%)`}
            </p>
          </div>
        </section>
      )}

      {/* Unified Segmented Tabs (Synthèse · Tableau · Devis · Factures · Modèle vierge) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          variant="segmented"
          ariaLabel="Vues du budget"
          value={activeTab}
          onChange={(id) => setActiveTab(id as BudgetTab)}
          className="overflow-x-auto"
          items={[
            {
              id: "overview",
              label: "Synthèse",
              icon: <PieChart className="h-3.5 w-3.5" aria-hidden="true" />,
            },
            {
              id: "table",
              label: "Tableau",
              icon: <Table2 className="h-3.5 w-3.5" aria-hidden="true" />,
              badge: budget?.lines.length ?? 0,
            },
            {
              id: "quotes",
              label: "Devis",
              badge: quotes.length,
            },
            {
              id: "invoices",
              label: "Factures",
              icon: <Receipt className="h-3.5 w-3.5" aria-hidden="true" />,
              badge: pendingInvoicesCount > 0 ? pendingInvoicesCount : undefined,
            },
            {
              id: "template",
              label: "Modèle vierge",
              icon: <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />,
            },
          ]}
        />

        {(activeTab === "invoices" || activeTab === "quotes") && (
          <WorkspaceSmartChip
            app="gmail"
            label="Gmail #drafts"
            status="Draft-First"
            tone="neutral"
            href="https://mail.google.com/mail/u/0/#drafts"
            meta={{
              title: "Brouillons comptabilité Pennylane",
              description:
                "Chaque facture validée crée strictement un brouillon Gmail HT (zéro envoi automatique).",
              policyNote: "Gmail Draft-First · 100 % HT",
            }}
          />
        )}
      </div>

      {/* TAB 1: Overview */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          {(budget?.lines.length ?? 0) === 0 ? (
            <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-[#111827]">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <FileSpreadsheet className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                Démarrez votre suivi budgétaire en 1 clic
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Importez votre fichier Excel existant ou copiez directement le
                modèle agence pour afficher les graphiques et le suivi de marge.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <label className="go-tactile inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2">
                  <Upload className="h-4 w-4" />
                  <span>{importing ? "Import..." : "Importer un Excel (.xlsx)"}</span>
                  <input
                    type="file"
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="sr-only"
                    disabled={importing}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleXlsxUpload(file);
                        e.target.value = "";
                      }
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() =>
                    void handleApplyBlankCategoryTemplate(projectCategory)
                  }
                  className="go-tactile inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                >
                  <Sparkles className="h-4 w-4" />
                  Modèle vierge ({PROJECT_CATEGORY_META[projectCategory].label})
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleCopyProdBudget()}
                  className="go-tactile inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Copy className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Utiliser le budget modèle Sheet
                </button>
              </div>
            </section>
          ) : (
            <CategoryChart
              categories={budget?.categories ?? []}
              summary={summary}
              selectedCategory={selectedCategory}
              onSelectCategory={(cat) => {
                setSelectedCategory(cat);
                setOverrunsOnly(false);
                if (cat) setActiveTab("table");
              }}
            />
          )}
        </div>
      )}

      {/* TAB 2: Spreadsheet */}
      {activeTab === "table" && (
        <BudgetTable
          key={`budget-table-${projectId}`}
          projectId={projectId}
          lines={budget?.lines ?? []}
          invoices={invoices}
          quotes={quotes}
          alerts={alerts}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          overrunsOnly={overrunsOnly}
          onToggleOverrunsOnly={setOverrunsOnly}
          onLineSaved={loadData}
          onError={handleApiError}
        />
      )}

      {/* TAB 3: Quotes (Devis) */}
      {activeTab === "quotes" && (
        <QuotesPanel
          key={`quotes-panel-${projectId}`}
          projectId={projectId}
          quotes={quotes}
          invoices={invoices}
          budgetLines={budget?.lines ?? []}
          onRefresh={loadData}
          onError={handleApiError}
        />
      )}

      {/* TAB 4: Invoices */}
      {activeTab === "invoices" && (
        <InvoicePipelinePanel
          key={`invoices-panel-${projectId}`}
          projectId={projectId}
          projectCode={projectCode}
          budgetLines={budget?.lines ?? []}
          invoices={invoices}
          quotes={quotes}
          onRefresh={loadData}
          onError={handleApiError}
          onCpConflictDetected={(msg, cps) => {
            setCpConflictAlert(
              cps && cps.length > 0 ? `${msg} (CP: ${cps.join(", ")})` : msg
            );
          }}
        />
      )}

      {/* TAB 5: Blank Budget Template Editor */}
      {activeTab === "template" && (
        <BudgetTemplateEditor
          initialCategory={projectCategory}
          projectHasLines={(budget?.lines.length ?? 0) > 0}
          applying={importing}
          onApply={async (cat, { replaceExisting }) => {
            await handleApplyBlankCategoryTemplate(cat, replaceExisting);
          }}
        />
      )}
    </div>
  );
}
