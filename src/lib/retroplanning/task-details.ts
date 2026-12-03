import { z } from "zod";

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_PRIORITY_META: Record<
  TaskPriority,
  { label: string; shortLabel: string; badgeClass: string; dotClass: string }
> = {
  LOW: {
    label: "Basse",
    shortLabel: "Basse",
    badgeClass:
      "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    dotClass: "bg-slate-400",
  },
  MEDIUM: {
    label: "Normale",
    shortLabel: "Normale",
    badgeClass:
      "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
    dotClass: "bg-indigo-500",
  },
  HIGH: {
    label: "Haute",
    shortLabel: "Haute",
    badgeClass:
      "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  URGENT: {
    label: "Urgente",
    shortLabel: "Urgente",
    badgeClass:
      "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    dotClass: "bg-rose-500",
  },
};

export const PRESET_TASK_LABELS = [
  { name: "Client", colorClass: "bg-sky-500/12 text-sky-700 dark:text-sky-300" },
  { name: "Créa", colorClass: "bg-pink-500/12 text-pink-700 dark:text-pink-300" },
  { name: "Dev", colorClass: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300" },
  { name: "Influence", colorClass: "bg-violet-500/12 text-violet-700 dark:text-violet-300" },
  { name: "Validation", colorClass: "bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  { name: "Admin", colorClass: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" },
] as const;

export function getTaskLabelClass(label: string): string {
  const found = PRESET_TASK_LABELS.find(
    (p) => p.name.toLowerCase() === label.trim().toLowerCase()
  );
  return (
    found?.colorClass ??
    "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
  );
}

export const TASK_LINK_KINDS = ["DRIVE", "EMAIL", "URL"] as const;
export type TaskLinkKind = (typeof TASK_LINK_KINDS)[number];

export const TaskLinkSchema = z.object({
  id: z.string().trim().min(1),
  kind: z.enum(TASK_LINK_KINDS).default("URL"),
  label: z.string().trim().max(160),
  url: z.string().trim().max(1000),
});

export const TaskChecklistItemSchema = z.object({
  id: z.string().trim().min(1),
  text: z.string().trim().max(240),
  done: z.boolean().default(false),
});

export const TaskDetailsSchema = z.object({
  description: z.string().max(6000).default(""),
  priority: z.enum(TASK_PRIORITIES).default("MEDIUM"),
  labels: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  links: z.array(TaskLinkSchema).max(20).default([]),
  checklist: z.array(TaskChecklistItemSchema).max(30).default([]),
});

export type TaskLink = z.infer<typeof TaskLinkSchema>;
export type TaskChecklistItem = z.infer<typeof TaskChecklistItemSchema>;
export type TaskDetails = z.infer<typeof TaskDetailsSchema>;

export const EMPTY_TASK_DETAILS: TaskDetails = {
  description: "",
  priority: "MEDIUM",
  labels: [],
  links: [],
  checklist: [],
};

export function parseTaskDetails(raw: string | null | undefined): TaskDetails {
  if (!raw || !raw.trim()) return { ...EMPTY_TASK_DETAILS };
  try {
    const parsed: unknown = JSON.parse(raw);
    const safe = TaskDetailsSchema.safeParse(parsed);
    if (safe.success) return safe.data;
  } catch {
    // fallback empty
  }
  return { ...EMPTY_TASK_DETAILS };
}

export function serializeTaskDetails(details: TaskDetails): string {
  const safe = TaskDetailsSchema.safeParse(details);
  if (!safe.success) return JSON.stringify(EMPTY_TASK_DETAILS);
  return JSON.stringify(safe.data);
}

export function inferTaskLinkKind(url: string): TaskLinkKind {
  const lower = url.trim().toLowerCase();
  if (
    lower.startsWith("mailto:") ||
    lower.includes("mail.google.com") ||
    lower.includes("outlook.")
  ) {
    return "EMAIL";
  }
  if (
    lower.includes("drive.google.com") ||
    lower.includes("docs.google.com") ||
    lower.includes("notion.so") ||
    lower.includes("figma.com")
  ) {
    return "DRIVE";
  }
  return "URL";
}

export function normalizeTaskLinkUrl(raw: string, kind: TaskLinkKind): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (
    /^https?:\/\//i.test(trimmed) ||
    /^mailto:/i.test(trimmed)
  ) {
    return trimmed;
  }
  if (kind === "EMAIL" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return `mailto:${trimmed}`;
  }
  return `https://${trimmed}`;
}

export interface TaskCreationSettings {
  defaultStatus: "A_FAIRE" | "EN_COURS" | "EN_ATTENTE_CLIENT";
  defaultPhase: string; // "__FIRST__" or explicit phase name
  defaultAssignee: "NONE" | "ME" | string;
  defaultDueOffset: "NONE" | "TODAY" | "TOMORROW" | "PLUS_3D" | "PLUS_7D";
  defaultPriority: TaskPriority;
  insertPosition: "TOP" | "BOTTOM";
  afterCreateBehavior: "CLOSE" | "KEEP_OPEN" | "OPEN_DETAIL";
  visibleFields: {
    description: boolean;
    links: boolean;
    checklist: boolean;
    priorityAndLabels: boolean;
    dates: boolean;
    milestone: boolean;
  };
}

export const DEFAULT_TASK_CREATION_SETTINGS: TaskCreationSettings = {
  defaultStatus: "A_FAIRE",
  defaultPhase: "__FIRST__",
  defaultAssignee: "NONE",
  defaultDueOffset: "NONE",
  defaultPriority: "MEDIUM",
  insertPosition: "TOP",
  afterCreateBehavior: "CLOSE",
  visibleFields: {
    description: true,
    links: true,
    checklist: true,
    priorityAndLabels: true,
    dates: true,
    milestone: true,
  },
};

const SETTINGS_STORAGE_KEY = "go-task-creation-settings-v1";

export function loadTaskCreationSettings(): TaskCreationSettings {
  if (typeof window === "undefined") return DEFAULT_TASK_CREATION_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_TASK_CREATION_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<TaskCreationSettings>;
    return {
      ...DEFAULT_TASK_CREATION_SETTINGS,
      ...parsed,
      visibleFields: {
        ...DEFAULT_TASK_CREATION_SETTINGS.visibleFields,
        ...(parsed.visibleFields ?? {}),
      },
    };
  } catch {
    return DEFAULT_TASK_CREATION_SETTINGS;
  }
}

export function saveTaskCreationSettings(settings: TaskCreationSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function computeDueDateFromOffset(
  todayIso: string,
  offset: TaskCreationSettings["defaultDueOffset"]
): string {
  if (offset === "NONE") return "";
  const [y, m, d] = todayIso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  const days =
    offset === "TODAY"
      ? 0
      : offset === "TOMORROW"
        ? 1
        : offset === "PLUS_3D"
          ? 3
          : 7;
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export interface TaskQuickTemplate {
  id: string;
  name: string;
  priority: TaskPriority;
  labels: string[];
  description: string;
  checklist: string[];
}

export const TASK_QUICK_TEMPLATES: readonly TaskQuickTemplate[] = [
  {
    id: "client-validation",
    name: "Validation client",
    priority: "HIGH",
    labels: ["Client", "Validation"],
    description: "Préparer et soumettre le livrable pour validation client.",
    checklist: [
      "Vérifier le livrable en interne",
      "Envoyer le lien par mail au client",
      "Intégrer les retours éventuels",
    ],
  },
  {
    id: "crea-deliverable",
    name: "Livrable créa / prod",
    priority: "MEDIUM",
    labels: ["Créa"],
    description: "Production d'un asset créatif ou livrable selon la charte.",
    checklist: [
      "Brief et specs vérifiés",
      "V1 produite et relue",
      "Export final déposé sur Drive",
    ],
  },
  {
    id: "mail-followup",
    name: "Suivi mail / CR",
    priority: "MEDIUM",
    labels: ["Client"],
    description: "Action issue d'un échange email ou d'un compte rendu Krisp.",
    checklist: [
      "Relire le fil mail ou CR associé",
      "Répondre avec les éléments attendus",
    ],
  },
];
