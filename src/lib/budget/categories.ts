export const BUDGET_SIMPLE_CATEGORIES = [
  "Production & Dev",
  "Talents & Influence",
  "Créa & Contenu",
  "Média & Ads",
  "Événementiel & Terrain",
  "Équipe & Pilotage",
  "Frais techniques & Divers",
] as const;

export type SimpleBudgetCategory = (typeof BUDGET_SIMPLE_CATEGORIES)[number];

export interface SimpleCategoryMeta {
  label: SimpleBudgetCategory;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
}

export const SIMPLE_CATEGORY_META: Record<
  SimpleBudgetCategory,
  SimpleCategoryMeta
> = {
  "Production & Dev": {
    label: "Production & Dev",
    shortLabel: "Prod & Dev",
    badgeClass:
      "bg-indigo-500/12 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300",
    dotClass: "bg-indigo-500",
  },
  "Talents & Influence": {
    label: "Talents & Influence",
    shortLabel: "Influence",
    badgeClass:
      "bg-violet-500/12 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300",
    dotClass: "bg-violet-500",
  },
  "Créa & Contenu": {
    label: "Créa & Contenu",
    shortLabel: "Créa",
    badgeClass:
      "bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300",
    dotClass: "bg-sky-500",
  },
  "Média & Ads": {
    label: "Média & Ads",
    shortLabel: "Média",
    badgeClass:
      "bg-amber-500/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  "Événementiel & Terrain": {
    label: "Événementiel & Terrain",
    shortLabel: "Event",
    badgeClass:
      "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
  },
  "Équipe & Pilotage": {
    label: "Équipe & Pilotage",
    shortLabel: "Équipe",
    badgeClass:
      "bg-zinc-200/80 text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-300",
    dotClass: "bg-zinc-500",
  },
  "Frais techniques & Divers": {
    label: "Frais techniques & Divers",
    shortLabel: "Technique",
    badgeClass:
      "bg-slate-200/70 text-slate-700 dark:bg-slate-700/60 dark:text-slate-300",
    dotClass: "bg-slate-400",
  },
};

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Classifies any raw Excel/template budget line category into one of the
 * 7 clean, human-friendly agency categories for easy browsing & filtering.
 */
export function resolveSimpleBudgetCategory(
  rawCategory: string | null | undefined,
  objet?: string | null
): SimpleBudgetCategory {
  const exact = BUDGET_SIMPLE_CATEGORIES.find(
    (c) => normalizeText(c) === normalizeText(rawCategory ?? "")
  );
  if (exact) return exact;

  const haystack = normalizeText(`${rawCategory ?? ""} ${objet ?? ""}`);

  if (
    /(media|ads|spark|sponsor|achat d'espace|achat espace|rp|presse|boost|paid|social ads)/.test(
      haystack
    )
  ) {
    return "Média & Ads";
  }
  if (
    /(influence|talent|createur|streamer|youtubeur|tiktok|casting|ambassadeur|agent)/.test(
      haystack
    )
  ) {
    return "Talents & Influence";
  }
  if (
    /(event|evenement|terrain|regie|logistique|lieu|salle|traiteur|dotation|lots|goodies|tournoi|lan|stand|scenographie|animation|animateur|speaker|transport|hotel|hebergement)/.test(
      haystack
    )
  ) {
    return "Événementiel & Terrain";
  }
  if (
    /(crea|design|graphi|da\b|direction artistique|key art|logo|motion|video|montage|tournage|photo|print|affiche|kakemono|sticker|bande annonce|trailer|kit com|social media|contenu|copy|redaction)/.test(
      haystack
    )
  ) {
    return "Créa & Contenu";
  }
  if (
    /(rh|equipe|interne|gestion de projet|cdp|chef de projet|pilotage|direction|conseil|consulting|strateg|coordination|account|commercial|reporting|suivi|weekly|reunion|honoraires)/.test(
      haystack
    )
  ) {
    return "Équipe & Pilotage";
  }
  if (
    /(prod|dev|jeu|map|fortnite|uefn|roblox|minecraft|3d|hud|asset|site|web|app|code|studio|tech|serveur|qa|test|son|sound|audio|musique)/.test(
      haystack
    )
  ) {
    return "Production & Dev";
  }
  return "Frais techniques & Divers";
}
