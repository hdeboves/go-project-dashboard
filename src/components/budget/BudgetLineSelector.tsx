"use client";

import {
  AlertTriangle,
  Check,
  ChevronRight,
  FolderPlus,
  Layers,
  Plus,
  Search,
  Sparkles,
  Table2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  BUDGET_SIMPLE_CATEGORIES,
  SIMPLE_CATEGORY_META,
  type SimpleBudgetCategory,
  resolveSimpleBudgetCategory,
} from "@/lib/budget/categories";
import {
  type MatchableBudgetLine,
  type MatchableQuoteRef,
  computeBudgetLineImpact,
  rankBudgetLineSuggestions,
} from "@/lib/budget/line-matcher";
import { showToast } from "@/lib/toast";

interface BudgetLineSelectorProps {
  projectId: string;
  lines: MatchableBudgetLine[];
  quotes?: MatchableQuoteRef[];
  value: string;
  selectedQuoteId?: string;
  onChange: (lineId: string, matchedQuoteId?: string | null) => void;
  onLineCreated?: (line: MatchableBudgetLine) => void;
  disabled?: boolean;
  optional?: boolean;
  vendorName?: string;
  prestationLabel?: string;
  amountHt?: number;
  compactMode?: boolean;
}

function formatEurShort(val: number): string {
  const rounded = Math.round(Number.isFinite(val) ? val : 0);
  const formatted = rounded
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  return `${formatted}\u00A0€`;
}

export function BudgetLineSelector({
  projectId,
  lines,
  quotes = [],
  value,
  selectedQuoteId = "",
  onChange,
  onLineCreated,
  disabled = false,
  optional = false,
  vendorName = "",
  prestationLabel = "",
  amountHt = 0,
  compactMode = false,
}: BudgetLineSelectorProps) {
  const [localAddedLines, setLocalAddedLines] = useState<MatchableBudgetLine[]>(
    []
  );
  const [changingSelection, setChangingSelection] = useState(false);
  const [activeFamily, setActiveFamily] =
    useState<SimpleBudgetCategory | null>(null);
  const [familySearch, setFamilySearch] = useState("");
  const [miniBudgetOpen, setMiniBudgetOpen] = useState(false);
  const [miniBudgetSearch, setMiniBudgetSearch] = useState("");

  // Inline quick-create state
  const [creatingMode, setCreatingMode] = useState(false);
  const [newCategory, setNewCategory] = useState<SimpleBudgetCategory>(
    "Production & Dev"
  );
  const [newObjet, setNewObjet] = useState("");
  const [newPreOpHt, setNewPreOpHt] = useState("");
  const [newExpenseType, setNewExpenseType] = useState<"EXTERNAL" | "RH">(
    "EXTERNAL"
  );
  const [submittingNew, setSubmittingNew] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const allLines = useMemo(() => {
    const byId = new Map<string, MatchableBudgetLine>();
    for (const l of lines) byId.set(l.id, l);
    for (const l of localAddedLines) byId.set(l.id, l);
    return Array.from(byId.values());
  }, [lines, localAddedLines]);

  const enrichedLines = useMemo(
    () =>
      allLines.map((line) => ({
        line,
        bucket: resolveSimpleBudgetCategory(line.category, line.objet),
        impact: computeBudgetLineImpact(line, amountHt),
      })),
    [allLines, amountHt]
  );

  const selectedEntry = useMemo(
    () => enrichedLines.find((e) => e.line.id === value) ?? null,
    [enrichedLines, value]
  );

  const topSuggestions = useMemo(
    () =>
      rankBudgetLineSuggestions({
        lines: allLines,
        quotes,
        vendorName,
        prestationLabel,
        amountHt,
        selectedQuoteId,
        maxResults: 3,
      }),
    [allLines, quotes, vendorName, prestationLabel, amountHt, selectedQuoteId]
  );

  const familySummaries = useMemo(() => {
    return BUDGET_SIMPLE_CATEGORIES.map((cat) => {
      const items = enrichedLines.filter((e) => e.bucket === cat);
      const totalRemaining = items.reduce(
        (s, e) => s + e.impact.remainingBefore,
        0
      );
      return {
        category: cat,
        meta: SIMPLE_CATEGORY_META[cat],
        items,
        count: items.length,
        totalRemaining,
      };
    });
  }, [enrichedLines]);

  const activeFamilyEntry = useMemo(
    () => familySummaries.find((f) => f.category === activeFamily) ?? null,
    [familySummaries, activeFamily]
  );

  const filteredActiveFamilyItems = useMemo(() => {
    if (!activeFamilyEntry) return [];
    const q = familySearch.trim().toLowerCase();
    if (!q) return activeFamilyEntry.items;
    return activeFamilyEntry.items.filter(
      (e) =>
        e.line.objet.toLowerCase().includes(q) ||
        e.line.category.toLowerCase().includes(q)
    );
  }, [activeFamilyEntry, familySearch]);

  const miniBudgetGroups = useMemo(() => {
    const q = miniBudgetSearch.trim().toLowerCase();
    return familySummaries
      .map((f) => ({
        ...f,
        items: q
          ? f.items.filter(
              (e) =>
                e.line.objet.toLowerCase().includes(q) ||
                e.line.category.toLowerCase().includes(q) ||
                f.category.toLowerCase().includes(q)
            )
          : f.items,
      }))
      .filter((f) => f.items.length > 0);
  }, [familySummaries, miniBudgetSearch]);

  const projectTotals = useMemo(() => {
    const totalPre = allLines.reduce((s, l) => s + (l.preOpTotalHt || 0), 0);
    const totalPost = allLines.reduce((s, l) => s + (l.postOpTotalHt || 0), 0);
    const safeAmt = Number.isFinite(amountHt) && amountHt > 0 ? amountHt : 0;
    return {
      totalPre,
      totalPost,
      totalPostAfter: totalPost + safeAmt,
    };
  }, [allLines, amountHt]);

  useEffect(() => {
    if (!miniBudgetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMiniBudgetOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [miniBudgetOpen]);

  function openQuickCreate(presetCategory?: SimpleBudgetCategory) {
    const initialObjet = (prestationLabel || vendorName || "").trim();
    const inferred =
      presetCategory ??
      activeFamily ??
      (initialObjet
        ? resolveSimpleBudgetCategory("", initialObjet)
        : "Production & Dev");
    setNewCategory(inferred);
    setNewObjet(initialObjet);
    setNewPreOpHt(
      amountHt > 0 ? String(Math.round(amountHt * 100) / 100) : ""
    );
    setCreateError(null);
    setCreatingMode(true);
    setChangingSelection(true);
  }

  function handleSelectLine(lineId: string, matchedQuoteId?: string | null) {
    onChange(lineId, matchedQuoteId);
    setChangingSelection(false);
    setCreatingMode(false);
    setMiniBudgetOpen(false);
  }

  async function handleCreateLine(e: React.FormEvent) {
    e.preventDefault();
    const objet = newObjet.trim();
    if (!objet) {
      setCreateError("Indiquez un intitulé pour ce poste budgétaire.");
      return;
    }
    const parsedPreOp = Number(newPreOpHt.replace(",", ".")) || 0;
    setSubmittingNew(true);
    setCreateError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/budget`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: newCategory,
          objet,
          expenseType: newExpenseType,
          preOpTotalHt: Math.max(0, parsedPreOp),
          saleTotalHt: Math.max(0, parsedPreOp),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        line?: {
          id: string;
          category: string;
          objet: string;
          preOpTotalHt: number;
          postOpTotalHt: number;
        };
        error?: string;
      };
      if (!res.ok || !json.line) {
        setCreateError(
          json.error ?? "Impossible de créer cette ligne budgétaire."
        );
        return;
      }

      const created: MatchableBudgetLine = {
        id: json.line.id,
        category: json.line.category,
        objet: json.line.objet,
        preOpTotalHt: json.line.preOpTotalHt ?? 0,
        postOpTotalHt: json.line.postOpTotalHt ?? 0,
      };
      setLocalAddedLines((prev) => [
        ...prev.filter((l) => l.id !== created.id),
        created,
      ]);
      onLineCreated?.(created);
      handleSelectLine(created.id, null);
      showToast(`Poste « ${created.objet} » créé et sélectionné.`);
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
    } catch {
      setCreateError("Erreur réseau lors de la création du poste.");
    } finally {
      setSubmittingNew(false);
    }
  }

  const showChooser = !selectedEntry || changingSelection || creatingMode;

  return (
    <div
      data-testid="visual-budget-line-selector"
      className="space-y-3 rounded-2xl border border-zinc-200/80 bg-zinc-50/60 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.025]"
    >
      {/* Header Row with Mini-Budget + New Line Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-indigo-500" />
          <span className="text-[11px] font-bold text-zinc-800 dark:text-zinc-100">
            Poste budgétaire {optional ? "(optionnel)" : "*"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMiniBudgetOpen(true)}
            data-testid="open-mini-budget-btn"
            className="go-tactile inline-flex items-center gap-1 rounded-lg border border-zinc-200/90 bg-white px-2 py-1 text-[10.5px] font-semibold text-zinc-700 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-zinc-200 dark:hover:border-indigo-400/50 dark:hover:text-indigo-300"
          >
            <Table2 className="h-3 w-3 text-indigo-500" />
            Mini-budget
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => openQuickCreate()}
            data-testid="budget-line-quick-create-btn"
            className="go-tactile inline-flex items-center gap-1 rounded-lg bg-indigo-500/12 px-2 py-1 text-[10.5px] font-semibold text-indigo-700 hover:bg-indigo-500/20 disabled:opacity-50 dark:bg-indigo-400/15 dark:text-indigo-300"
          >
            <Plus className="h-3 w-3" />
            Nouveau poste
          </button>
        </div>
      </div>

      {/* Currently Selected Card (Crystal-clear Before → After Gauge) */}
      {selectedEntry && (
        <div
          className={`rounded-xl border p-3 transition-colors ${
            selectedEntry.impact.willOverrun
              ? "border-rose-500/35 bg-rose-500/[0.06] dark:border-rose-400/30 dark:bg-rose-500/[0.1]"
              : "border-indigo-500/35 bg-indigo-500/[0.06] dark:border-indigo-400/30 dark:bg-indigo-500/[0.1]"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-white">
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                    SIMPLE_CATEGORY_META[selectedEntry.bucket].badgeClass
                  }`}
                >
                  {SIMPLE_CATEGORY_META[selectedEntry.bucket].shortLabel}
                </span>
                <span className="truncate text-xs font-bold text-zinc-950 dark:text-white">
                  {selectedEntry.line.objet}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] tabular-nums text-zinc-600 dark:text-zinc-300">
                <span>
                  Prévu :{" "}
                  <strong>{formatEurShort(selectedEntry.line.preOpTotalHt)}</strong>
                </span>
                <span>
                  Engagé :{" "}
                  <strong>{formatEurShort(selectedEntry.line.postOpTotalHt)}</strong>
                </span>
                <span
                  className={
                    selectedEntry.impact.willOverrun
                      ? "font-bold text-rose-600 dark:text-rose-300"
                      : "font-semibold text-emerald-700 dark:text-emerald-300"
                  }
                >
                  {selectedEntry.impact.willOverrun
                    ? `Dépassement : +${formatEurShort(selectedEntry.impact.overrunAmount)}`
                    : `Reste après : ${formatEurShort(selectedEntry.impact.remainingAfter)}`}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {optional && !disabled && (
                <button
                  type="button"
                  onClick={() => {
                    onChange("", null);
                    setChangingSelection(true);
                  }}
                  aria-label="Retirer le poste"
                  className="rounded-lg p-1 text-zinc-400 hover:bg-white/60 hover:text-zinc-700 dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              {!disabled && (
                <button
                  type="button"
                  onClick={() => {
                    setCreatingMode(false);
                    setChangingSelection((v) => !v);
                  }}
                  className="go-tactile rounded-lg border border-zinc-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-zinc-100"
                >
                  {changingSelection ? "Fermer" : "Changer"}
                </button>
              )}
            </div>
          </div>

          {/* Visual Consumption Gauge (Before + Projected Slice) */}
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.1]">
            <div className="relative flex h-full w-full">
              <div
                style={{ width: `${selectedEntry.impact.beforePct}%` }}
                className="h-full bg-zinc-500/70 dark:bg-zinc-400/60"
              />
              <div
                style={{
                  width: `${Math.max(0, selectedEntry.impact.afterPct - selectedEntry.impact.beforePct)}%`,
                }}
                className={`h-full ${
                  selectedEntry.impact.willOverrun
                    ? "bg-rose-500"
                    : "bg-indigo-500"
                }`}
              />
            </div>
          </div>
        </div>
      )}

      {/* INLINE QUICK-CREATE CARD */}
      {creatingMode && !disabled && (
        <form
          onSubmit={(e) => void handleCreateLine(e)}
          className="space-y-3 rounded-xl border border-indigo-400/40 bg-white p-3.5 shadow-sm dark:border-indigo-400/30 dark:bg-[#14161C]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-white">
              <FolderPlus className="h-4 w-4 text-indigo-500" />
              Créer un nouveau poste budgétaire
            </span>
            <button
              type="button"
              onClick={() => setCreatingMode(false)}
              aria-label="Fermer la création"
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div>
            <p className="mb-1.5 text-[10.5px] font-semibold text-zinc-500 dark:text-zinc-400">
              Choisissez la famille
            </p>
            <div className="flex flex-wrap gap-1.5">
              {BUDGET_SIMPLE_CATEGORIES.map((cat) => {
                const active = newCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setNewCategory(cat)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:text-zinc-300 dark:hover:bg-white/[0.12]"
                    }`}
                  >
                    {SIMPLE_CATEGORY_META[cat].shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
              Intitulé du poste *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={newObjet}
              onChange={(e) => setNewObjet(e.target.value)}
              placeholder="ex : Montage vidéo trailer, Talent Gotaga..."
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                Budget prévu HT (€)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={newPreOpHt}
                onChange={(e) => setNewPreOpHt(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs tabular-nums text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                Type de dépense
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-200 bg-zinc-100/80 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.04]">
                <button
                  type="button"
                  onClick={() => setNewExpenseType("EXTERNAL")}
                  className={`rounded-lg py-1 text-[11px] font-semibold transition-colors ${
                    newExpenseType === "EXTERNAL"
                      ? "bg-white text-zinc-900 shadow-2xs dark:bg-indigo-600 dark:text-white"
                      : "text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  Externe
                </button>
                <button
                  type="button"
                  onClick={() => setNewExpenseType("RH")}
                  className={`rounded-lg py-1 text-[11px] font-semibold transition-colors ${
                    newExpenseType === "RH"
                      ? "bg-white text-zinc-900 shadow-2xs dark:bg-indigo-600 dark:text-white"
                      : "text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  Interne
                </button>
              </div>
            </div>
          </div>

          {createError && (
            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
              {createError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreatingMode(false)}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-50 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-300"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submittingNew || !newObjet.trim()}
              data-testid="budget-line-quick-create-submit"
              className="go-btn-primary go-tactile inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-[11px] font-semibold disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {submittingNew ? "Création..." : "Créer et sélectionner"}
            </button>
          </div>
        </form>
      )}

      {/* ZERO-DROPDOWN VISUAL CHOOSER: TOP 3 RECOMMENDATIONS + FAMILY TILES */}
      {showChooser && !creatingMode && !disabled && (
        <div className="space-y-3.5">
          {allLines.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-5 text-center dark:border-white/[0.1] dark:bg-white/[0.02]">
              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                Ce projet n&apos;a encore aucun poste budgétaire.
              </p>
              <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                Créez directement votre premier poste ici pour imputer cette
                pièce.
              </p>
              <button
                type="button"
                onClick={() => openQuickCreate()}
                className="go-btn-primary go-tactile mt-3 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                Créer mon premier poste
              </button>
            </div>
          ) : (
            <>
              {/* 1. TOP 3 SMART RECOMMENDATIONS (1 click, zero search) */}
              {topSuggestions.length > 0 && (
                <div>
                  <p className="mb-2 inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.08em] text-indigo-600 uppercase dark:text-indigo-400">
                    <Sparkles className="h-3 w-3" />
                    Recommandés pour cette pièce
                  </p>
                  <div
                    className={`grid gap-2 ${
                      compactMode ? "grid-cols-1" : "sm:grid-cols-1"
                    }`}
                  >
                    {topSuggestions.map((sug) => {
                      const isPicked = sug.line.id === value;
                      const reasonClass =
                        sug.reasonTone === "violet"
                          ? "bg-violet-500/15 text-violet-700 dark:text-violet-300"
                          : sug.reasonTone === "emerald"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : sug.reasonTone === "sky"
                              ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                              : "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300";

                      return (
                        <button
                          key={sug.line.id}
                          type="button"
                          onClick={() =>
                            handleSelectLine(sug.line.id, sug.matchedQuoteId)
                          }
                          data-testid={`recommended-line-${sug.line.id}`}
                          className={`go-tactile group w-full rounded-xl border p-2.5 text-left transition-all ${
                            isPicked
                              ? "border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/40 dark:border-indigo-400 dark:bg-indigo-500/15"
                              : "border-zinc-200/80 bg-white hover:border-indigo-400/60 hover:bg-indigo-50/30 dark:border-white/[0.08] dark:bg-[#111216] dark:hover:border-indigo-400/50 dark:hover:bg-white/[0.04]"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${reasonClass}`}
                            >
                              {sug.reason}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                SIMPLE_CATEGORY_META[sug.bucket].badgeClass
                              }`}
                            >
                              {SIMPLE_CATEGORY_META[sug.bucket].shortLabel}
                            </span>
                          </div>

                          <div className="mt-1.5 flex items-baseline justify-between gap-2">
                            <p className="truncate text-xs font-bold text-zinc-900 group-hover:text-indigo-700 dark:text-white dark:group-hover:text-indigo-300">
                              {sug.line.objet}
                            </p>
                            <span
                              className={`shrink-0 font-mono text-[10.5px] font-semibold tabular-nums ${
                                sug.impact.willOverrun
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-emerald-700 dark:text-emerald-300"
                              }`}
                            >
                              {sug.impact.willOverrun
                                ? `Dépasse +${formatEurShort(sug.impact.overrunAmount)}`
                                : `Reste ${formatEurShort(sug.impact.remainingAfter)}`}
                            </span>
                          </div>

                          {/* Mini Before → After Bar */}
                          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-white/[0.08]">
                            <div className="flex h-full w-full">
                              <div
                                style={{ width: `${sug.impact.beforePct}%` }}
                                className="h-full bg-zinc-400/70 dark:bg-zinc-500"
                              />
                              <div
                                style={{
                                  width: `${Math.max(0, sug.impact.afterPct - sug.impact.beforePct)}%`,
                                }}
                                className={`h-full ${
                                  sug.impact.willOverrun
                                    ? "bg-rose-500"
                                    : "bg-indigo-500"
                                }`}
                              />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 2. VISUAL FAMILY TILES → CARDS (Zero chaotic dropdown!) */}
              <div>
                <p className="mb-2 font-mono text-[10px] font-semibold tracking-[0.08em] text-zinc-500 uppercase dark:text-zinc-400">
                  Ou choisir par grande famille
                </p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {familySummaries
                    .filter((f) => f.count > 0)
                    .map((fam) => {
                      const isOpen = activeFamily === fam.category;
                      return (
                        <button
                          key={fam.category}
                          type="button"
                          onClick={() => {
                            setActiveFamily((cur) =>
                              cur === fam.category ? null : fam.category
                            );
                            setFamilySearch("");
                          }}
                          className={`go-tactile flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-all ${
                            isOpen
                              ? "border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-500/15"
                              : "border-zinc-200/80 bg-white hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[#111216] dark:hover:border-white/[0.16]"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${fam.meta.dotClass}`}
                              />
                              <span className="truncate text-[11px] font-bold text-zinc-900 dark:text-white">
                                {fam.meta.shortLabel}
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
                              {fam.count} poste{fam.count > 1 ? "s" : ""} ·{" "}
                              {formatEurShort(fam.totalRemaining)}
                            </p>
                          </div>
                          <ChevronRight
                            className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform ${
                              isOpen ? "rotate-90 text-indigo-500" : ""
                            }`}
                          />
                        </button>
                      );
                    })}
                </div>

                {/* Expanded Family Cards */}
                {activeFamilyEntry && (
                  <div className="mt-2.5 space-y-2 rounded-xl border border-indigo-200/80 bg-white p-2.5 dark:border-indigo-400/25 dark:bg-[#14161C]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-zinc-900 dark:text-white">
                        {activeFamilyEntry.category} ({activeFamilyEntry.count})
                      </span>
                      {activeFamilyEntry.count > 5 && (
                        <div className="relative w-40">
                          <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-zinc-400" />
                          <input
                            type="text"
                            value={familySearch}
                            onChange={(e) => setFamilySearch(e.target.value)}
                            placeholder="Filtrer..."
                            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-1 pr-2 pl-6 text-[11px] text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.05] dark:text-white"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid max-h-52 gap-1.5 overflow-y-auto pr-0.5">
                      {filteredActiveFamilyItems.map(({ line, impact }) => {
                        const isSelected = line.id === value;
                        return (
                          <button
                            key={line.id}
                            type="button"
                            onClick={() => handleSelectLine(line.id, null)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                              isSelected
                                ? "border-indigo-500 bg-indigo-50/70 font-semibold text-indigo-800 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200"
                                : "border-zinc-200/70 bg-zinc-50/70 text-zinc-800 hover:border-indigo-300 hover:bg-white dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-zinc-200 dark:hover:border-indigo-400/40"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[11.5px] font-semibold">
                                {line.objet}
                              </p>
                              <p className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
                                Prévu {formatEurShort(line.preOpTotalHt)} ·
                                Engagé {formatEurShort(line.postOpTotalHt)}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                                impact.willOverrun
                                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                  : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                              }`}
                            >
                              {impact.willOverrun
                                ? `+${formatEurShort(impact.overrunAmount)}`
                                : `Reste ${formatEurShort(impact.remainingAfter)}`}
                            </span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          openQuickCreate(activeFamilyEntry.category)
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-indigo-300/80 bg-indigo-50/40 py-2 text-[11px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-50 dark:border-indigo-400/30 dark:bg-indigo-500/[0.07] dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Créer un poste dans {activeFamilyEntry.meta.shortLabel}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. MINI-BUDGET INTERACTIVE BACKUP MODAL (Click any row in the real budget table!) */}
      {miniBudgetOpen && (
        <div
          onClick={() => setMiniBudgetOpen(false)}
          className="animate-backdrop-in fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs sm:p-6"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Sélectionner un poste dans le mini-budget"
            onClick={(e) => e.stopPropagation()}
            className="animate-dialog-in flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#111216]"
          >
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-3.5 dark:border-white/[0.08]">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
                  <Table2 className="h-4 w-4 text-indigo-500" />
                  Mini-budget interactif · Cliquez sur une ligne pour l&apos;imputer
                </h3>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                  Coût projet engagé : {formatEurShort(projectTotals.totalPost)} →{" "}
                  <strong className="text-indigo-600 dark:text-indigo-300">
                    {formatEurShort(projectTotals.totalPostAfter)}
                  </strong>{" "}
                  / {formatEurShort(projectTotals.totalPre)} prévu HT
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative w-48 sm:w-56">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    autoFocus
                    value={miniBudgetSearch}
                    onChange={(e) => setMiniBudgetSearch(e.target.value)}
                    placeholder="Rechercher une ligne..."
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-1.5 pr-3 pl-8 text-xs text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMiniBudgetOpen(false);
                    openQuickCreate();
                  }}
                  className="go-btn-primary go-tactile inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nouveau poste
                </button>
                <button
                  type="button"
                  aria-label="Fermer le mini-budget"
                  onClick={() => setMiniBudgetOpen(false)}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Interactive Budget Table */}
            <div className="flex-1 overflow-y-auto p-4">
              {miniBudgetGroups.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Aucune ligne budgétaire ne correspond à votre recherche.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMiniBudgetOpen(false);
                      openQuickCreate();
                    }}
                    className="go-btn-primary go-tactile mt-3 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Créer cette ligne budgétaire
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {miniBudgetGroups.map((group) => (
                    <div
                      key={group.category}
                      className="overflow-hidden rounded-xl border border-zinc-200/80 dark:border-white/[0.08]"
                    >
                      <div className="flex items-center justify-between gap-2 bg-zinc-50 px-3.5 py-2 dark:bg-white/[0.04]">
                        <span className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white">
                          <span
                            className={`h-2 w-2 rounded-full ${group.meta.dotClass}`}
                          />
                          {group.category}
                          <span className="font-mono text-[10.5px] font-normal text-zinc-500">
                            ({group.items.length})
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setMiniBudgetOpen(false);
                            openQuickCreate(group.category);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                        >
                          <Plus className="h-3 w-3" />
                          Ligne ici
                        </button>
                      </div>

                      <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                        {group.items.map(({ line, impact }) => {
                          const isSelected = line.id === value;
                          return (
                            <button
                              key={line.id}
                              type="button"
                              onClick={() => handleSelectLine(line.id, null)}
                              className={`grid w-full grid-cols-12 items-center gap-2 px-3.5 py-2.5 text-left text-xs transition-colors ${
                                isSelected
                                  ? "bg-indigo-50/80 dark:bg-indigo-500/20"
                                  : "bg-white hover:bg-indigo-50/40 dark:bg-[#111216] dark:hover:bg-white/[0.04]"
                              }`}
                            >
                              <div className="col-span-5 min-w-0">
                                <p className="truncate font-semibold text-zinc-900 dark:text-white">
                                  {line.objet}
                                </p>
                                {line.category !== group.category && (
                                  <p className="truncate text-[10px] text-zinc-400">
                                    {line.category}
                                  </p>
                                )}
                              </div>
                              <div className="col-span-2 text-right font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-300">
                                {formatEurShort(line.preOpTotalHt)}
                              </div>
                              <div className="col-span-2 text-right font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                                {formatEurShort(line.postOpTotalHt)}
                              </div>
                              <div className="col-span-3 flex items-center justify-end gap-1.5">
                                {impact.willOverrun && (
                                  <AlertTriangle className="h-3 w-3 shrink-0 text-rose-500" />
                                )}
                                <span
                                  className={`font-mono text-[11px] font-semibold tabular-nums ${
                                    impact.willOverrun
                                      ? "text-rose-600 dark:text-rose-400"
                                      : "text-emerald-700 dark:text-emerald-300"
                                  }`}
                                >
                                  {impact.willOverrun
                                    ? `+${formatEurShort(impact.overrunAmount)}`
                                    : formatEurShort(impact.remainingAfter)}
                                </span>
                                {isSelected && (
                                  <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-300" />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
