"use client";

import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Image as ImageIcon,
  ListChecks,
  Palette,
  Presentation,
  Target,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  BANNER_THEMES,
  type ProjectBannerTheme,
  type ProjectFicheData,
  normalizeBannerImageUrl,
} from "@/lib/projects/fiche";
import { showToast } from "@/lib/toast";

interface ProjectHeroBannerProps {
  projectId: string;
  codeProjet: string;
  client: string;
  nomJeu: string;
  soldBudgetLabel: string;
  budgetStatusLabel: string;
  budgetStatusTone: "indigo" | "emerald" | "amber" | "rose";
  endDateLabel: string;
  countdownLabel: string;
  countdownTone: "indigo" | "amber" | "rose" | "emerald" | "slate";
  tasksPct: number;
  doneTasks: number;
  totalTasks: number;
  urgentCount: number;
  initialFiche: ProjectFicheData;
  canEdit: boolean;
}

const THEME_STYLES: Record<
  ProjectBannerTheme,
  { label: string; bg: string; swatch: string }
> = {
  indigo: {
    label: "Indigo Studio",
    bg: "from-[#1e1b4b] via-[#312e81] to-[#4338ca]",
    swatch: "bg-indigo-600",
  },
  sky: {
    label: "Océan",
    bg: "from-[#0c4a6e] via-[#075985] to-[#0284c7]",
    swatch: "bg-sky-600",
  },
  emerald: {
    label: "Émeraude",
    bg: "from-[#064e3b] via-[#065f46] to-[#059669]",
    swatch: "bg-emerald-600",
  },
  violet: {
    label: "Esport",
    bg: "from-[#2e1065] via-[#4c1d95] to-[#6d28d9]",
    swatch: "bg-violet-600",
  },
  amber: {
    label: "Solaire",
    bg: "from-[#451a03] via-[#78350f] to-[#b45309]",
    swatch: "bg-amber-600",
  },
  slate: {
    label: "Carbone",
    bg: "from-[#0f172a] via-[#1e293b] to-[#334155]",
    swatch: "bg-slate-700",
  },
};

export function ProjectHeroBanner({
  projectId,
  codeProjet,
  client,
  nomJeu,
  soldBudgetLabel,
  budgetStatusLabel,
  budgetStatusTone,
  endDateLabel,
  countdownLabel,
  countdownTone,
  tasksPct,
  doneTasks,
  totalTasks,
  urgentCount,
  initialFiche,
  canEdit,
}: ProjectHeroBannerProps) {
  const [theme, setTheme] = useState<ProjectBannerTheme>(
    initialFiche.bannerTheme ?? "indigo"
  );
  const [imageUrl, setImageUrl] = useState(initialFiche.bannerImageUrl ?? "");
  const [imageDraft, setImageDraft] = useState(
    initialFiche.bannerImageUrl ?? ""
  );
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const safeCoverUrl = normalizeBannerImageUrl(imageUrl);
  const themeStyle = THEME_STYLES[theme] ?? THEME_STYLES.indigo;

  const kpis = initialFiche.kpis ?? [];
  const achievedKpis = kpis.filter((k) => k.achieved).length;
  const kpiSummaryPreview =
    kpis.length > 0
      ? kpis
          .slice(0, 2)
          .map((k) => (k.target ? `${k.target} ${k.label}` : k.label))
          .join(" · ")
      : "Aucun KPI défini";

  async function saveBanner(
    nextTheme: ProjectBannerTheme,
    nextImageUrl: string
  ) {
    if (!canEdit) return;
    setSaving(true);
    try {
      const cleanedUrl = normalizeBannerImageUrl(nextImageUrl);
      const res = await fetch(`/api/projects/${projectId}/fiche`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...initialFiche,
          bannerTheme: nextTheme,
          bannerImageUrl: cleanedUrl,
        }),
      });
      if (!res.ok) {
        showToast("Impossible d'enregistrer la bannière.", "error");
        return;
      }
      setTheme(nextTheme);
      setImageUrl(cleanedUrl);
      setImageDraft(cleanedUrl);
      showToast("Bannière mise à jour.");
    } catch {
      showToast("Erreur réseau lors de la mise à jour.", "error");
    } finally {
      setSaving(false);
    }
  }

  const budgetAccentClass =
    budgetStatusTone === "rose"
      ? "text-rose-200"
      : budgetStatusTone === "amber"
        ? "text-amber-200"
        : budgetStatusTone === "emerald"
          ? "text-emerald-200"
          : "text-white/75";

  const countdownAccentClass =
    countdownTone === "rose"
      ? "text-rose-200"
      : countdownTone === "amber"
        ? "text-amber-200"
        : countdownTone === "emerald"
          ? "text-emerald-200"
          : "text-indigo-200";

  return (
    <section
      data-testid="project-hero-banner"
      className="relative overflow-hidden rounded-2xl border border-slate-900/10 shadow-[0_8px_24px_-14px_rgba(30,27,75,0.45)] dark:border-white/[0.08]"
    >
      <div
        className={`relative bg-gradient-to-r ${themeStyle.bg} px-4 py-3.5 sm:px-6 sm:py-4`}
      >
        {safeCoverUrl && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={safeCoverUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40 mix-blend-luminosity"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/65 to-slate-950/55" />
          </>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 h-48 w-48 rounded-full bg-white/[0.08] blur-3xl"
        />

        {/* Condensed Top Row: Title + Single CP pill + Primary CTA */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <h1 className="truncate text-lg font-extrabold tracking-[-0.025em] text-white sm:text-xl">
              {client} — {nomJeu}
            </h1>
            <span className="shrink-0 rounded-md border border-white/20 bg-white/12 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white backdrop-blur-xs">
              CP {codeProjet}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/weeklys"
              className="go-tactile inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-bold text-indigo-700 shadow-sm hover:bg-indigo-50"
            >
              <Presentation className="h-3.5 w-3.5" />
              Préparer le Weekly
            </Link>

            {canEdit && (
              <button
                type="button"
                onClick={() => setCustomizerOpen((v) => !v)}
                aria-label="Personnaliser la bannière"
                title="Personnaliser la bannière"
                className="go-tactile inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white backdrop-blur-xs hover:bg-white/20"
              >
                <Palette className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Condensed 5-Metric Key Recap Strip: Montant vendu · Date de fin · Avancement · KPIs attendus · Statut */}
        <div
          data-testid="banner-key-recap"
          className="relative z-10 mt-3 grid grid-cols-2 gap-2 border-t border-white/15 pt-3 sm:grid-cols-3 lg:grid-cols-5"
        >
          <Link
            href="/budget"
            data-testid="cockpit-sold-budget-kpi"
            className="rounded-xl bg-black/20 px-3 py-1.5 backdrop-blur-xs transition-colors hover:bg-black/30"
          >
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-white/75">
              <Wallet className="h-3 w-3" />
              Montant vendu (HT)
            </p>
            <p className="mt-0.5 truncate font-mono text-xs font-bold tabular-nums text-white">
              {soldBudgetLabel}{" "}
              <span
                data-testid="cockpit-budget-status-pill"
                className={`font-sans text-[11px] font-semibold ${budgetAccentClass}`}
              >
                · {budgetStatusLabel}
              </span>
            </p>
          </Link>

          <Link
            href="/retroplanning"
            data-testid="cockpit-end-date-kpi"
            className="rounded-xl bg-black/20 px-3 py-1.5 backdrop-blur-xs transition-colors hover:bg-black/30"
          >
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-white/75">
              <CalendarClock className="h-3 w-3" />
              Date de fin
            </p>
            <p className="mt-0.5 truncate font-mono text-xs font-bold tabular-nums text-white">
              {endDateLabel}{" "}
              <span
                className={`font-sans text-[11px] font-semibold ${countdownAccentClass}`}
              >
                · {countdownLabel}
              </span>
            </p>
          </Link>

          <Link
            href="/retroplanning"
            data-testid="cockpit-tasks-kpi"
            className="rounded-xl bg-black/20 px-3 py-1.5 backdrop-blur-xs transition-colors hover:bg-black/30"
          >
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-white/75">
              <ListChecks className="h-3 w-3" />
              Avancement
            </p>
            <p className="mt-0.5 truncate font-mono text-xs font-bold tabular-nums text-white">
              {tasksPct}%{" "}
              <span className="font-sans text-[11px] font-medium text-white/75">
                ({doneTasks}/{totalTasks})
              </span>
            </p>
          </Link>

          <div
            data-testid="banner-kpis-recap"
            title={
              kpis.length > 0
                ? kpis
                    .map((k) => (k.target ? `${k.label} : ${k.target}` : k.label))
                    .join(" | ")
                : "Aucun KPI défini"
            }
            className="rounded-xl bg-black/20 px-3 py-1.5 backdrop-blur-xs"
          >
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-white/75">
              <Target className="h-3 w-3" />
              KPIs attendus
              {kpis.length > 0 && (
                <span className="font-mono text-[11px] text-emerald-200">
                  ({achievedKpis}/{kpis.length})
                </span>
              )}
            </p>
            <p className="mt-0.5 truncate text-xs font-bold text-white">
              {kpiSummaryPreview}
            </p>
          </div>

          <div className="col-span-2 rounded-xl bg-black/20 px-3 py-1.5 backdrop-blur-xs sm:col-span-1">
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-white/75">
              {urgentCount > 0 ? (
                <AlertCircle className="h-3 w-3 text-amber-300" />
              ) : (
                <CheckCircle2 className="h-3 w-3 text-emerald-300" />
              )}
              Statut
            </p>
            <p className="mt-0.5 truncate text-xs font-bold text-white">
              {urgentCount > 0 ? (
                <span className="text-amber-200">
                  {urgentCount} priorité{urgentCount > 1 ? "s" : ""} à traiter
                </span>
              ) : (
                <span className="text-emerald-200">Sous contrôle</span>
              )}
            </p>
          </div>
        </div>

        {/* Inline Banner Customizer Drawer */}
        {customizerOpen && canEdit && (
          <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-slate-950/65 p-3 text-xs text-white backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-white/80">
                Couleur :
              </span>
              {BANNER_THEMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={saving}
                  onClick={() => void saveBanner(t, imageUrl)}
                  title={THEME_STYLES[t].label}
                  aria-label={`Thème ${THEME_STYLES[t].label}`}
                  className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-transform hover:scale-110 ${THEME_STYLES[t].swatch} ${
                    theme === t ? "scale-110 border-white" : "border-white/30"
                  }`}
                >
                  {theme === t && <Check className="h-3 w-3 text-white" />}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveBanner(theme, imageDraft);
              }}
              className="flex min-w-[220px] flex-1 flex-wrap items-center gap-2 sm:max-w-md"
            >
              <div className="relative min-w-0 flex-1">
                <ImageIcon className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-white/60" />
                <input
                  type="url"
                  value={imageDraft}
                  onChange={(e) => setImageDraft(e.target.value)}
                  placeholder="URL image de bannière (https://...)"
                  className="w-full rounded-lg border border-white/20 bg-white/10 py-1.5 pr-2.5 pl-8 text-[11px] text-white placeholder:text-white/55 focus:border-white/50 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-900 hover:bg-indigo-50 disabled:opacity-50"
              >
                Appliquer
              </button>
              {imageUrl && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveBanner(theme, "")}
                  className="rounded-lg border border-white/20 px-2.5 py-1.5 text-[11px] text-white/85 hover:bg-white/10"
                >
                  Retirer
                </button>
              )}
              <button
                type="button"
                onClick={() => setCustomizerOpen(false)}
                aria-label="Fermer"
                className="rounded-lg p-1 text-white/70 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </section>
  );
}
