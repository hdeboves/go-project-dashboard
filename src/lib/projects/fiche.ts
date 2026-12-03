import { z } from "zod";

export const CLIENT_ROLE_LABELS = {
  CLIENT_FINAL: "Client final",
  AGENCE_INTERMEDIAIRE: "Agence intermédiaire (client direct GO)",
  PARTENAIRE: "Partenaire",
} as const;

export type ProjectClientRole = keyof typeof CLIENT_ROLE_LABELS;

export const ProjectClientContactSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().max(160),
  role: z
    .enum(["CLIENT_FINAL", "AGENCE_INTERMEDIAIRE", "PARTENAIRE"])
    .default("CLIENT_FINAL"),
  websiteUrl: z.string().trim().max(500).default(""),
});

export const ProjectExpectedKpiSchema = z.object({
  id: z.string().trim().min(1),
  label: z.string().trim().max(200),
  target: z.string().trim().max(120).default(""),
  achieved: z.boolean().default(false),
});

export const ProjectDeliverableItemSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().max(220),
  category: z.string().trim().max(100).optional().default(""),
  dueDate: z.string().trim().max(32).optional().default(""),
  validated: z.boolean().default(false),
  validatedBy: z.string().trim().max(120).nullable().optional().default(null),
  validatedAt: z.string().trim().max(64).nullable().optional().default(null),
});

export const BANNER_THEMES = [
  "indigo",
  "sky",
  "emerald",
  "violet",
  "amber",
  "slate",
] as const;

export type ProjectBannerTheme = (typeof BANNER_THEMES)[number];

export const STICKY_NOTE_COLORS = [
  "amber",
  "sky",
  "emerald",
  "violet",
  "rose",
] as const;

export type StickyNoteColor = (typeof STICKY_NOTE_COLORS)[number];

export const ProjectStickyNoteSchema = z.object({
  id: z.string().trim().min(1),
  content: z.string().max(600),
  color: z.enum(STICKY_NOTE_COLORS).default("amber"),
  pinned: z.boolean().optional().default(false),
  author: z.string().trim().max(120).optional().default(""),
  updatedAt: z.string().trim().max(64).optional().default(""),
});

export const ProjectFicheSchema = z.object({
  clients: z.array(ProjectClientContactSchema).default([]),
  startDate: z.string().trim().max(32).default(""),
  endDate: z.string().trim().max(32).default(""),
  brief: z.string().max(4000).default(""),
  kpis: z.array(ProjectExpectedKpiSchema).default([]),
  deliverables: z.array(ProjectDeliverableItemSchema).default([]),
  stickyNotes: z.array(ProjectStickyNoteSchema).optional().default([]),
  risks: z.string().max(4000).default(""),
  opportunities: z.string().max(4000).default(""),
  rex: z.string().max(4000).default(""),
  bannerTheme: z.enum(BANNER_THEMES).optional().default("indigo"),
  bannerImageUrl: z.string().trim().max(1000).optional().default(""),
  updatedByName: z.string().nullable().optional().default(null),
  updatedAtIso: z.string().nullable().optional().default(null),
});

export type ProjectClientContact = z.infer<typeof ProjectClientContactSchema>;
export type ProjectExpectedKpi = z.infer<typeof ProjectExpectedKpiSchema>;
export type ProjectDeliverableItem = z.infer<
  typeof ProjectDeliverableItemSchema
>;
export type ProjectStickyNote = z.infer<typeof ProjectStickyNoteSchema>;
export type ProjectFicheData = z.infer<typeof ProjectFicheSchema>;

export function normalizeBannerImageUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return "";
}

export function normalizeWebsiteUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function formatWebsiteDisplay(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return trimmed
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/+$/, "");
}

export function parseProjectFiche(
  rawJson: string | null | undefined,
  fallback: {
    clientName: string;
    derivedStartDate?: string;
    derivedEndDate?: string;
  }
): ProjectFicheData {
  let parsedObj: unknown = {};
  if (rawJson && rawJson.trim()) {
    try {
      parsedObj = JSON.parse(rawJson);
    } catch {
      parsedObj = {};
    }
  }

  const safe = ProjectFicheSchema.safeParse(parsedObj);
  const data: ProjectFicheData = safe.success
    ? safe.data
    : {
        clients: [],
        startDate: "",
        endDate: "",
        brief: "",
        kpis: [],
        deliverables: [],
        stickyNotes: [],
        risks: "",
        opportunities: "",
        rex: "",
        bannerTheme: "indigo",
        bannerImageUrl: "",
        updatedByName: null,
        updatedAtIso: null,
      };

  const clients =
    data.clients.length > 0
      ? data.clients
      : [
          {
            id: "client-primary",
            name: fallback.clientName,
            role: "CLIENT_FINAL" as const,
            websiteUrl: "",
          },
        ];

  return {
    ...data,
    clients,
    startDate: data.startDate || fallback.derivedStartDate || "",
    endDate: data.endDate || fallback.derivedEndDate || "",
  };
}

export function summarizeFicheDiff(
  prev: ProjectFicheData,
  next: ProjectFicheData
): string {
  const changed: string[] = [];

  if (JSON.stringify(prev.clients) !== JSON.stringify(next.clients)) {
    changed.push("clients");
  }
  if (prev.startDate !== next.startDate || prev.endDate !== next.endDate) {
    changed.push("dates");
  }
  if (prev.brief.trim() !== next.brief.trim()) {
    changed.push("brief");
  }
  if (JSON.stringify(prev.kpis) !== JSON.stringify(next.kpis)) {
    changed.push("KPI attendus");
  }
  if (JSON.stringify(prev.deliverables) !== JSON.stringify(next.deliverables)) {
    const newlyValidated = next.deliverables.find((d) => {
      const old = prev.deliverables.find((o) => o.id === d.id);
      return d.validated && (!old || !old.validated);
    });
    if (newlyValidated) {
      changed.push(`livrable validé (« ${newlyValidated.title} »)`);
    } else {
      changed.push("livrables");
    }
  }
  if (prev.risks.trim() !== next.risks.trim()) {
    changed.push("risques");
  }
  if (prev.opportunities.trim() !== next.opportunities.trim()) {
    changed.push("opportunités");
  }
  if (prev.rex.trim() !== next.rex.trim()) {
    changed.push("REX");
  }
  if (
    JSON.stringify(prev.stickyNotes ?? []) !==
    JSON.stringify(next.stickyNotes ?? [])
  ) {
    changed.push("post-its");
  }
  if (
    (prev.bannerTheme ?? "indigo") !== (next.bannerTheme ?? "indigo") ||
    (prev.bannerImageUrl ?? "").trim() !== (next.bannerImageUrl ?? "").trim()
  ) {
    changed.push("bannière");
  }

  if (changed.length === 0) return "Fiche projet enregistrée";
  return `Mis à jour : ${changed.slice(0, 3).join(", ")}${changed.length > 3 ? ` (+${changed.length - 3})` : ""}`;
}
