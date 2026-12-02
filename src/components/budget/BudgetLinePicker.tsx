"use client";

import {
  Check,
  ChevronDown,
  FolderPlus,
  Plus,
  Search,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  BUDGET_SIMPLE_CATEGORIES,
  SIMPLE_CATEGORY_META,
  type SimpleBudgetCategory,
  resolveSimpleBudgetCategory,
} from "@/lib/budget/categories";
import { showToast } from "@/lib/toast";

export interface BudgetLinePickerOption {
  id: string;
  category: string;
  objet: string;
  preOpTotalHt: number;
  postOpTotalHt: number;
}

interface BudgetLinePickerProps {
  projectId: string;
  lines: BudgetLinePickerOption[];
  value: string;
  onChange: (lineId: string) => void;
  onLineCreated?: (line: BudgetLinePickerOption) => void;
  disabled?: boolean;
  optional?: boolean;
  suggestedObjet?: string;
  suggestedAmountHt?: number;
  placeholder?: string;
  inputId?: string;
}

function formatEurShort(val: number): string {
  const rounded = Math.round(Number.isFinite(val) ? val : 0);
  const formatted = rounded
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  return `${formatted}\u00A0€`;
}

export function BudgetLinePicker({
  projectId,
  lines,
  value,
  onChange,
  onLineCreated,
  disabled = false,
  optional = false,
  suggestedObjet = "",
  suggestedAmountHt,
  placeholder = "Choisir un poste budgétaire…",
  inputId,
}: BudgetLinePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeBucket, setActiveBucket] = useState<
    "ALL" | SimpleBudgetCategory
  >("ALL");
  const [localAddedLines, setLocalAddedLines] = useState<
    BudgetLinePickerOption[]
  >([]);

  // Inline quick-create form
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

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const allLines = useMemo(() => {
    const byId = new Map<string, BudgetLinePickerOption>();
    for (const l of lines) byId.set(l.id, l);
    for (const l of localAddedLines) byId.set(l.id, l);
    return Array.from(byId.values());
  }, [lines, localAddedLines]);

  const enrichedLines = useMemo(
    () =>
      allLines.map((line) => ({
        ...line,
        bucket: resolveSimpleBudgetCategory(line.category, line.objet),
        remainingHt: line.preOpTotalHt - line.postOpTotalHt,
      })),
    [allLines]
  );

  const selectedLine = useMemo(
    () => enrichedLines.find((l) => l.id === value) ?? null,
    [enrichedLines, value]
  );

  const availableBuckets = useMemo(() => {
    const present = new Set(enrichedLines.map((l) => l.bucket));
    return BUDGET_SIMPLE_CATEGORIES.filter((c) => present.has(c));
  }, [enrichedLines]);

  const groupedLines = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = enrichedLines.filter((line) => {
      if (activeBucket !== "ALL" && line.bucket !== activeBucket) return false;
      if (
        q &&
        !line.objet.toLowerCase().includes(q) &&
        !line.category.toLowerCase().includes(q) &&
        !line.bucket.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const groups: Array<{
      bucket: SimpleBudgetCategory;
      items: typeof filtered;
    }> = [];
    for (const cat of BUDGET_SIMPLE_CATEGORIES) {
      const items = filtered.filter((l) => l.bucket === cat);
      if (items.length > 0) {
        groups.push({ bucket: cat, items });
      }
    }
    return groups;
  }, [enrichedLines, activeBucket, query]);

  useEffect(() => {
    if (!open) return;
    if (!creatingMode) {
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 15);
      return () => window.clearTimeout(t);
    }
  }, [open, creatingMode]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setCreatingMode(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (creatingMode) {
          setCreatingMode(false);
        } else {
          setOpen(false);
        }
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, creatingMode]);

  function openCreateMode() {
    const initialName = query.trim() || suggestedObjet.trim();
    setNewObjet(initialName);
    setNewCategory(
      activeBucket !== "ALL"
        ? activeBucket
        : initialName
          ? resolveSimpleBudgetCategory("", initialName)
          : "Production & Dev"
    );
    setNewPreOpHt(
      suggestedAmountHt && suggestedAmountHt > 0
        ? String(Math.round(suggestedAmountHt * 100) / 100)
        : ""
    );
    setCreateError(null);
    setCreatingMode(true);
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

      const created: BudgetLinePickerOption = {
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
      onChange(created.id);
      setCreatingMode(false);
      setOpen(false);
      setQuery("");
      showToast(`Poste « ${created.objet} » créé (${created.category}).`);
      window.dispatchEvent(new CustomEvent("go:shell-refresh"));
    } catch {
      setCreateError("Erreur réseau lors de la création du poste.");
    } finally {
      setSubmittingNew(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        id={inputId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid="budget-line-picker-trigger"
        onClick={() => {
          setOpen((v) => !v);
          setCreatingMode(false);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs text-slate-900 transition-colors hover:border-indigo-300 hover:bg-white focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:border-indigo-500/60"
      >
        {selectedLine ? (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                SIMPLE_CATEGORY_META[selectedLine.bucket].badgeClass
              }`}
            >
              {SIMPLE_CATEGORY_META[selectedLine.bucket].shortLabel}
            </span>
            <span className="truncate font-semibold text-slate-900 dark:text-white">
              {selectedLine.objet}
            </span>
            <span
              className={`ml-auto shrink-0 font-mono text-[10.5px] font-semibold tabular-nums ${
                selectedLine.remainingHt < 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              Reste {formatEurShort(selectedLine.remainingHt)}
            </span>
          </div>
        ) : (
          <span className="truncate text-slate-500 dark:text-slate-400">
            {placeholder}
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Sélectionner ou créer un poste budgétaire"
          data-testid="budget-line-picker-popover"
          className="animate-popover-in absolute right-0 left-0 z-50 mt-1.5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#14161C]"
        >
          {creatingMode ? (
            <form
              onSubmit={(e) => void handleCreateLine(e)}
              className="space-y-3 p-3.5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-white/[0.07]">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <FolderPlus className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Nouveau poste budgétaire
                </div>
                <button
                  type="button"
                  onClick={() => setCreatingMode(false)}
                  aria-label="Retour à la liste"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Catégorie
                </label>
                <div className="flex flex-wrap gap-1">
                  {BUDGET_SIMPLE_CATEGORIES.map((cat) => {
                    const active = newCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setNewCategory(cat)}
                        className={`rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                          active
                            ? "bg-indigo-600 text-white shadow-2xs"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.12]"
                        }`}
                      >
                        {SIMPLE_CATEGORY_META[cat].shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Intitulé du poste *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newObjet}
                  onChange={(e) => setNewObjet(e.target.value)}
                  placeholder="ex : Montage vidéo trailer, Talent Gotaga..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Budget prévu HT (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newPreOpHt}
                    onChange={(e) => setNewPreOpHt(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Type de coût
                  </label>
                  <select
                    value={newExpenseType}
                    onChange={(e) =>
                      setNewExpenseType(e.target.value as "EXTERNAL" | "RH")
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/[0.1] dark:bg-[#171920] dark:text-white"
                  >
                    <option value="EXTERNAL">Externe (Prestataire)</option>
                    <option value="RH">Interne (Équipe RH)</option>
                  </select>
                </div>
              </div>

              {createError && (
                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {createError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreatingMode(false)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-300"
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
          ) : (
            <>
              {/* Search + Quick-create CTA */}
              <div className="border-b border-slate-100 p-2.5 dark:border-white/[0.07]">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Rechercher un poste ou catégorie…"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-white"
                    />
                    {query && (
                      <button
                        type="button"
                        aria-label="Effacer"
                        onClick={() => setQuery("")}
                        className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={openCreateMode}
                    data-testid="budget-line-quick-create-btn"
                    className="go-tactile inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Nouveau poste
                  </button>
                </div>

                {/* Clean Category Filter Chips */}
                {availableBuckets.length > 1 && (
                  <div className="mt-2 flex items-center gap-1 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => setActiveBucket("ALL")}
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                        activeBucket === "ALL"
                          ? "bg-slate-900 text-white dark:bg-indigo-500"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-white/[0.06] dark:text-slate-300"
                      }`}
                    >
                      Tout ({enrichedLines.length})
                    </button>
                    {availableBuckets.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setActiveBucket(cat)}
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                          activeBucket === cat
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-white/[0.06] dark:text-slate-300"
                        }`}
                      >
                        {SIMPLE_CATEGORY_META[cat].shortLabel}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Grouped Budget Lines */}
              <div className="max-h-64 overflow-y-auto p-1.5">
                {optional && (
                  <button
                    type="button"
                    role="option"
                    aria-selected={!value}
                    onClick={() => {
                      onChange("");
                      setOpen(false);
                    }}
                    className={`mb-1 flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                      !value
                        ? "bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                        : "text-slate-500 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-white/[0.05]"
                    }`}
                  >
                    <span>— Aucun poste sélectionné —</span>
                    {!value && <Check className="h-3.5 w-3.5" />}
                  </button>
                )}

                {groupedLines.length === 0 ? (
                  <div className="px-3 py-5 text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {query.trim()
                        ? `Aucun poste trouvé pour « ${query.trim()} ».`
                        : "Aucun poste budgétaire sur ce projet."}
                    </p>
                    <button
                      type="button"
                      onClick={openCreateMode}
                      className="go-btn-primary go-tactile mt-2.5 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {query.trim()
                        ? `Créer le poste « ${query.trim()} »`
                        : "Créer mon premier poste budgétaire"}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {groupedLines.map(({ bucket, items }) => (
                      <div key={bucket}>
                        <div className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${SIMPLE_CATEGORY_META[bucket].dotClass}`}
                          />
                          {bucket}
                        </div>
                        <div className="space-y-0.5">
                          {items.map((line) => {
                            const isSelected = line.id === value;
                            return (
                              <button
                                key={line.id}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onClick={() => {
                                  onChange(line.id);
                                  setOpen(false);
                                }}
                                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                  isSelected
                                    ? "bg-indigo-50 font-semibold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200"
                                    : "text-slate-800 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-medium">
                                    {line.objet}
                                  </p>
                                  {line.category !== bucket && (
                                    <p className="truncate text-[10px] text-slate-400 dark:text-slate-500">
                                      {line.category}
                                    </p>
                                  )}
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <span
                                    className={`font-mono text-[10.5px] font-semibold tabular-nums ${
                                      line.remainingHt < 0
                                        ? "text-rose-600 dark:text-rose-400"
                                        : "text-slate-500 dark:text-slate-400"
                                    }`}
                                  >
                                    {line.remainingHt >= 0 ? "Reste " : ""}
                                    {formatEurShort(line.remainingHt)}
                                  </span>
                                  {isSelected && (
                                    <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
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

              {/* Footer quick-create bar */}
              <div className="border-t border-slate-100 bg-slate-50/70 p-2 dark:border-white/[0.07] dark:bg-white/[0.02]">
                <button
                  type="button"
                  onClick={openCreateMode}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Poste inexistant ? Créer une ligne budgétaire ici
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
