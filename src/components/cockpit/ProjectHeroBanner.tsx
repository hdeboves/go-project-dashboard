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
  categoryLabel: string;
  soldBudgetLabel: string;
  budgetStatusLabel: string;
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
  categoryLabel,
  soldBudgetLabel,
  budgetStatusLabel,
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
      className="relative overflow-hidden rounded-2xl border border-slate-900/10 shadow-[0_10px_30px_-15px_rgba(30,27,75,0.45)] dark:border-white/[0.08]"
    >
      <div
        className={`relative bg-gradient-to-r ${themeStyle.bg} px-5 py-5 sm:px-7 sm:py-6`}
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
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-white/[0.08] blur-3xl"
        />

        {/* Top Row: Identity + Primary CTA */}
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-white/20 bg-white/12 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white backdrop-blur-xs">
                CP {codeProjet}
              </span>
              <span className="rounded-md border border-white/15 bg-black/20 px-2 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur-xs">
                {categoryLabel}
              </span>
            </div>

            <h1 className="truncate text-xl font-extrabold tracking-[-0.025em] text-white sm:text-[26px] sm:leading-tight">
              {client} — {nomJeu}
            </h1>

            {initialFiche.brief.trim().length > 0 && (
              <p className="max-w-3xl truncate text-xs text-white/80">
                {initialFiche.brief.trim()}
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Link
              href="/weeklys"
              className="go-tactile inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-indigo-700 shadow-sm hover:bg-indigo-50"
            >
              <Presentation className="h-4 w-4" />
              Préparer le Weekly
            </Link>

            {canEdit && (
              <button
                type="button"
                onClick={() => setCustomizerOpen((v) => !v)}
                aria-label="Personnaliser la bannière"
                title="Personnaliser la bannière"
                className="go-tactile inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white backdrop-blur-xs hover:bg-white/20"
              >
                <Palette className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Executive Key-Info Recap Strip right inside the banner */}
        <div
          data-testid="banner-key-recap"
          className="relative z-10 mt-4 grid grid-cols-2 gap-2 border-t border-white/15 pt-3.5 sm:grid-cols-4"
        >
          <div className="rounded-xl bg-black/20 px-3 py-2 backdrop-blur-xs">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/75">
              <Wallet className="h-3 w-3" />
              Montant vendu
            </p>
            <p className="mt-0.5 truncate font-mono text-xs font-bold tabular-nums text-white sm:text-sm">
              {soldBudgetLabel}{" "}
              <span className="font-sans text-[11px] font-medium text-white/75">
                · {budgetStatusLabel}
              </span>
            </p>
          </div>

          <div className="rounded-xl bg-black/20 px-3 py-2 backdrop-blur-xs">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/75">
              <CalendarClock className="h-3 w-3" />
              Date de fin
            </p>
            <p className="mt-0.5 truncate font-mono text-xs font-bold tabular-nums text-white sm:text-sm">
              {endDateLabel}{" "}
              <span
                className={`font-sans text-[11px] font-semibold ${countdownAccentClass}`}
              >
                · {countdownLabel}
              </span>
            </p>
          </div>

          <div className="rounded-xl bg-black/20 px-3 py-2 backdrop-blur-xs">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/75">
              <ListChecks className="h-3 w-3" />
              Avancement
            </p>
            <p className="mt-0.5 truncate font-mono text-xs font-bold tabular-nums text-white sm:text-sm">
              {tasksPct}%{" "}
              <span className="font-sans text-[11px] font-medium text-white/75">
                ({doneTasks}/{totalTasks} tâches)
              </span>
            </p>
          </div>

          <div className="rounded-xl bg-black/20 px-3 py-2 backdrop-blur-xs">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/75">
              {urgentCount > 0 ? (
                <AlertCircle className="h-3 w-3 text-amber-300" />
              ) : (
                <CheckCircle2 className="h-3 w-3 text-emerald-300" />
              )}
              Statut
            </p>
            <p className="mt-0.5 truncate text-xs font-bold text-white sm:text-sm">
              {urgentCount > 0 ? (
                <span className="text-amber-200">
                  {urgentCount} priorité{urgentCount > 1 ? "s" : ""} à traiter
                </span>
              ) : (
                <span className="text-emerald-200">Projet sous contrôle</span>
              )}
            </p>
          </div>
        </div>

        {/* Inline Banner Customizer Drawer */}
        {customizerOpen && canEdit && (
          <div className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-slate-950/65 p-3 text-xs text-white backdrop-blur-md">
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
