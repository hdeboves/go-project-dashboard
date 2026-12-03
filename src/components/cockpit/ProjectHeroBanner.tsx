"use client";

import {
  AlertCircle,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  ListChecks,
  Palette,
  Pencil,
  Plus,
  Save,
  Target,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  BANNER_THEMES,
  CLIENT_ROLE_LABELS,
  type ProjectBannerTheme,
  type ProjectClientContact,
  type ProjectClientRole,
  type ProjectFicheData,
  formatWebsiteDisplay,
  normalizeBannerImageUrl,
  normalizeWebsiteUrl,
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

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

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
  const router = useRouter();
  const [theme, setTheme] = useState<ProjectBannerTheme>(
    initialFiche.bannerTheme ?? "indigo"
  );
  const [imageUrl, setImageUrl] = useState(initialFiche.bannerImageUrl ?? "");
  const [imageDraft, setImageDraft] = useState(
    initialFiche.bannerImageUrl ?? ""
  );

  // Live project identity & metadata edited directly from the banner
  const [projectName, setProjectName] = useState(nomJeu);
  const [projectClient, setProjectClient] = useState(client);
  const [clients, setClients] = useState<ProjectClientContact[]>(
    initialFiche.clients
  );
  const [startDate, setStartDate] = useState(initialFiche.startDate);
  const [endDate, setEndDate] = useState(initialFiche.endDate);

  const [activeDrawer, setActiveDrawer] = useState<"none" | "edit" | "theme">(
    "none"
  );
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

  async function saveBannerAppearance(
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

  async function handleSaveProjectFiche(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    const cleanName = projectName.trim();
    if (!cleanName) {
      showToast("Le nom du projet ne peut pas être vide.", "error");
      return;
    }
    setSaving(true);
    try {
      const primaryClientName =
        clients.find((c) => c.name.trim().length > 0)?.name.trim() ||
        projectClient.trim();
      const res = await fetch(`/api/projects/${projectId}/fiche`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nomJeu: cleanName,
          client: primaryClientName,
          clients,
          startDate,
          endDate,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        project?: { nomJeu?: string; client?: string };
        fiche?: ProjectFicheData;
        summary?: string;
        error?: string;
      };
      if (!res.ok) {
        showToast(
          json.error ?? "Impossible d'enregistrer les informations du projet.",
          "error"
        );
        return;
      }
      if (json.project?.nomJeu) setProjectName(json.project.nomJeu);
      if (json.project?.client) setProjectClient(json.project.client);
      if (json.fiche?.clients) setClients(json.fiche.clients);
      if (json.fiche) {
        setStartDate(json.fiche.startDate);
        setEndDate(json.fiche.endDate);
      }
      setActiveDrawer("none");
      showToast(json.summary ?? "Fiche projet mise à jour.");
      window.dispatchEvent(new Event("go:shell-refresh"));
      router.refresh();
    } catch {
      showToast("Erreur réseau lors de l'enregistrement.", "error");
    } finally {
      setSaving(false);
    }
  }

  function handleAddClient() {
    const nextRole: ProjectClientRole = clients.some(
      (c) => c.role === "AGENCE_INTERMEDIAIRE"
    )
      ? "PARTENAIRE"
      : "AGENCE_INTERMEDIAIRE";
    setClients((prev) => [
      ...prev,
      { id: uid("cli"), name: "", role: nextRole, websiteUrl: "" },
    ]);
  }

  function handleUpdateClient(
    id: string,
    patch: Partial<ProjectClientContact>
  ) {
    setClients((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
  }

  function handleRemoveClient(id: string) {
    setClients((prev) => prev.filter((c) => c.id !== id));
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
        className={`relative bg-gradient-to-r ${themeStyle.bg} px-4 py-3 sm:px-5 sm:py-3.5`}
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

        {/* Row 1: Project Title (no client prefix) + Single CP + Clients inline + Edit & Theme buttons */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h1
              data-testid="banner-project-title"
              className="truncate text-lg font-extrabold tracking-[-0.025em] text-white sm:text-xl"
            >
              {projectName}
            </h1>
            <span className="shrink-0 rounded-md border border-white/20 bg-white/12 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white backdrop-blur-xs">
              CP {codeProjet}
            </span>

            {/* Client(s) & Intermédiaire inline right on the banner */}
            <div
              data-testid="banner-clients-list"
              className="flex flex-wrap items-center gap-1.5"
            >
              {clients.map((c) => {
                const safeUrl = normalizeWebsiteUrl(c.websiteUrl);
                const roleTag =
                  c.role === "AGENCE_INTERMEDIAIRE"
                    ? "Intermédiaire"
                    : c.role === "PARTENAIRE"
                      ? "Partenaire"
                      : "Client";
                return (
                  <span
                    key={c.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/20 px-2 py-0.5 text-[11px] text-white/95 backdrop-blur-xs"
                  >
                    <Building2 className="h-3 w-3 shrink-0 text-white/70" />
                    <span className="font-semibold">
                      {c.name || "Client sans nom"}
                    </span>
                    <span className="rounded bg-white/12 px-1 text-[11px] text-white/80">
                      {roleTag}
                    </span>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noreferrer"
                        title={safeUrl}
                        className="inline-flex items-center gap-0.5 text-indigo-200 hover:text-white hover:underline"
                      >
                        <Globe className="h-3 w-3" />
                        <span className="hidden md:inline">
                          {formatWebsiteDisplay(c.websiteUrl)}
                        </span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </span>
                );
              })}
            </div>
          </div>

          {canEdit && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((d) => (d === "edit" ? "none" : "edit"))
                }
                data-testid="banner-edit-project-btn"
                className={`go-tactile inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold backdrop-blur-xs transition-colors ${
                  activeDrawer === "edit"
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "border border-white/25 bg-white/12 text-white hover:bg-white/20"
                }`}
              >
                <Pencil className="h-3.5 w-3.5" />
                Modifier la fiche
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((d) => (d === "theme" ? "none" : "theme"))
                }
                aria-label="Personnaliser la bannière"
                title="Personnaliser la bannière"
                className={`go-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border backdrop-blur-xs transition-colors ${
                  activeDrawer === "theme"
                    ? "border-white bg-white text-indigo-700"
                    : "border-white/20 bg-white/10 text-white hover:bg-white/20"
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Row 2: Ultra-compact 5-Metric Recap Strip */}
        <div
          data-testid="banner-key-recap"
          className="relative z-10 mt-2.5 grid grid-cols-2 gap-1.5 border-t border-white/15 pt-2.5 sm:grid-cols-3 lg:grid-cols-5"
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

        {/* DRAWER A: Modifier la fiche projet (Nom du projet, Clients & Intermédiaires, Dates) */}
        {activeDrawer === "edit" && canEdit && (
          <form
            onSubmit={(e) => void handleSaveProjectFiche(e)}
            data-testid="banner-edit-project-form"
            className="relative z-10 mt-3 space-y-4 rounded-xl border border-white/20 bg-slate-950/75 p-4 text-xs text-white backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-2.5">
              <p className="text-xs font-bold text-white">
                Modifier la fiche projet
              </p>
              <button
                type="button"
                onClick={() => setActiveDrawer("none")}
                aria-label="Fermer"
                className="rounded-lg p-1 text-white/70 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Project Name + Dates */}
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label
                  htmlFor="banner-project-name-input"
                  className="mb-1 block text-[11px] font-semibold text-white/80"
                >
                  Nom du projet
                </label>
                <input
                  id="banner-project-name-input"
                  type="text"
                  required
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Ex : Map Fortnite Saison 2..."
                  className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white placeholder:text-white/50 focus:border-white/50 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-white/80">
                  <Calendar className="h-3 w-3" />
                  Date de début
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl border border-white/20 bg-white/10 px-2.5 py-2 font-mono text-xs text-white focus:border-white/50 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-indigo-200">
                  <CalendarClock className="h-3 w-3" />
                  Date de fin
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-xl border border-indigo-300/50 bg-indigo-500/20 px-2.5 py-2 font-mono text-xs font-semibold text-white focus:border-white focus:outline-none"
                />
              </div>
            </div>

            {/* Clients & Intermédiaires */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-white/80">
                  Client(s) &amp; Agence intermédiaire
                </span>
                <button
                  type="button"
                  onClick={handleAddClient}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                >
                  <Plus className="h-3 w-3" />
                  Ajouter
                </button>
              </div>

              <div className="space-y-2">
                {clients.map((c) => (
                  <div key={c.id} className="grid gap-2 sm:grid-cols-12">
                    <input
                      type="text"
                      value={c.name}
                      onChange={(e) =>
                        handleUpdateClient(c.id, { name: e.target.value })
                      }
                      placeholder="Nom du client ou agence..."
                      className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-white/50 focus:border-white/50 focus:outline-none sm:col-span-4"
                    />
                    <select
                      aria-label="Rôle du client"
                      value={c.role}
                      onChange={(e) =>
                        handleUpdateClient(c.id, {
                          role: e.target.value as ProjectClientRole,
                        })
                      }
                      className="rounded-xl border border-white/20 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-white/50 focus:outline-none sm:col-span-3"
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
                        value={c.websiteUrl}
                        onChange={(e) =>
                          handleUpdateClient(c.id, {
                            websiteUrl: e.target.value,
                          })
                        }
                        placeholder="https://site-client.com"
                        className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 font-mono text-xs text-white placeholder:text-white/50 focus:border-white/50 focus:outline-none"
                      />
                      {clients.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveClient(c.id)}
                          aria-label={`Retirer ${c.name}`}
                          className="rounded-lg p-1.5 text-white/70 hover:bg-rose-500/25 hover:text-rose-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-white/15 pt-3">
              <button
                type="button"
                onClick={() => setActiveDrawer("none")}
                className="rounded-xl px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/10"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                data-testid="banner-save-project-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Enregistrement..." : "Enregistrer"}
              </button>
            </div>
          </form>
        )}

        {/* DRAWER B: Personnaliser couleur / image de bannière */}
        {activeDrawer === "theme" && canEdit && (
          <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-slate-950/70 p-3 text-xs text-white backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-white/80">
                Couleur :
              </span>
              {BANNER_THEMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={saving}
                  onClick={() => void saveBannerAppearance(t, imageUrl)}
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
                void saveBannerAppearance(theme, imageDraft);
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
                  onClick={() => void saveBannerAppearance(theme, "")}
                  className="rounded-lg border border-white/20 px-2.5 py-1.5 text-[11px] text-white/85 hover:bg-white/10"
                >
                  Retirer
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveDrawer("none")}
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
