/**
 * Authoritative Opaque-Box Constants for GO L'Intrus Live E2E Suite.
 * Derived strictly from ORIGINAL_REQUEST.md, PROJECT.md, and TEST_INFRA.md.
 * Zero imports from src/ or prisma/.
 */

export const DEFAULT_LIVE_BASE_URL = "https://go-project-dashboard.vercel.app";

export const LIVE_BASE_URL: string =
  process.env.E2E_BASE_URL ||
  process.env.PLAYWRIGHT_BASE_URL ||
  DEFAULT_LIVE_BASE_URL;

export interface AppRouteSpec {
  path: string;
  label: string;
  requiresAuthGate: boolean;
}

/** All 12 Next.js App Router pages of GO L'Intrus. */
export const APP_ROUTES: readonly AppRouteSpec[] = [
  { path: "/", label: "Fiche projet", requiresAuthGate: true },
  { path: "/projects", label: "Vue d'ensemble", requiresAuthGate: true },
  { path: "/retroplanning", label: "Tâches & Planning", requiresAuthGate: true },
  { path: "/budget", label: "Budget", requiresAuthGate: true },
  { path: "/drive", label: "Fichiers Drive", requiresAuthGate: true },
  { path: "/meetings", label: "Comptes rendus", requiresAuthGate: true },
  { path: "/calendar", label: "Agenda", requiresAuthGate: true },
  { path: "/weeklys", label: "Weeklys Clients", requiresAuthGate: true },
  { path: "/reporting", label: "Reporting Bilan", requiresAuthGate: true },
  { path: "/team", label: "Équipe", requiresAuthGate: true },
  { path: "/profile", label: "Mon profil", requiresAuthGate: true },
  { path: "/settings", label: "Paramètres", requiresAuthGate: false },
];

export const REPRESENTATIVE_AUDIT_ROUTES: readonly string[] = [
  "/",
  "/projects",
  "/budget",
  "/drive",
  "/retroplanning",
  "/settings",
];

/** R4 Non-Negotiable Budget Thresholds. */
export const R4_BUDGET_THRESHOLDS = {
  VIGILANCE_PCT: 90,
  SOLDE_EXACT_PCT: 100,
  SOLDE_LABEL: "Soldé 100 %",
  OVERRUN_MIN_PCT_EXCLUSIVE: 100,
} as const;

/** R4 Non-Negotiable 100% HT Supplier Invoice Rules (Zero VAT/TVA). */
export const R4_INVOICE_RULES = {
  HT_ONLY: true,
  TVA_RATE: 0,
  FILENAME_REGEX:
    /^[a-zA-Z0-9À-ÿ-]+_[0-9A-Za-z-]+_[a-zA-Z0-9À-ÿ-]+_\d{4}-\d{2}-\d{2}\.pdf$/,
  PENNYLANE_SUBJECT_REGEX: /^Facture - .+ - .+$/,
  PENNYLANE_TO: "gamersorigin-8j117x7x@suppliers.pennylane.com",
  VIGILANCE_THRESHOLD_EUR: 3000,
} as const;

/** R4 Non-Negotiable Gmail Draft-First & Google Workspace OAuth Scope Rules. */
export const R4_OAUTH_RULES = {
  FORBIDDEN_SCOPES: [
    "https://www.googleapis.com/auth/gmail.send",
    "gmail.send",
  ] as const,
  REQUIRED_WORKSPACE_SCOPES: [
    "https://www.googleapis.com/auth/drive",
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/presentations",
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.compose",
    "https://www.googleapis.com/auth/gmail.modify",
    "https://www.googleapis.com/auth/calendar",
  ] as const,
  ALLOWED_WORKSPACE_DOMAINS: ["@gamersorigin.com", "@lintrus.fr"] as const,
} as const;

/** R4 Non-Negotiable Historical PROD Immutable Drive IDs (matches sandbox-guard PROD_IMMUTABLE_IDS). */
export const PROD_IMMUTABLE_IDS: readonly string[] = [
  "1b_c-pS0XiAWyP6AdgZdfvqZLvipNP5g3",
  "16Vi3KE-5GzGTGsBtgSBnfhHu2cm20nxD",
  "1QUSOShHJmAlch3kP5F0RIf5txwyQ7Y6wf20A0jgCtMw",
  "1ZG9mRIyDYDqTzJIGjGtJ4-ridgl6Cm2hqb75m1ba9XQ",
  "1C136EAzwoOUJI1DypSzBjr-vO6riZk3ncRKbI_9XAY0",
  "1969-5uTXrKOlfOnEcYDfANfvl4trkn9wQNVPFJEckRU",
  "1HWSWvNiTRxINZwsPHIHAa8SvhgwpP9euh3L-h1XCMrE",
];

/** Top-level Shared Drive & Après-Vente containers protected from direct writes outside sandbox bootstrap. */
export const PROTECTED_CONTAINER_IDS: readonly string[] = [
  "0AH0MevQO5Eh6Uk9PVA",
  "1MM7Gaz-ZkJ64pqqt7rGZF56OiiWjoWyb",
];

/** Secret field names and raw secret prefixes that MUST NEVER appear unmasked in API payloads. */
export const FORBIDDEN_SECRET_KEYS: readonly string[] = [
  "geminiApiKey",
  "clientSecret",
  "googleClientSecret",
  "refreshToken",
  "refreshTokenEnc",
  "accessToken",
  "accessTokenEnc",
  "valueEnc",
  "krispWebhookSecret",
  "GOOGLE_CLIENT_SECRET",
  "GEMINI_API_KEY",
];

export const UNMASKED_SECRET_VALUE_PATTERNS: readonly RegExp[] = [
  /^AIza[0-9A-Za-z_-]{20,}$/,
  /^GOCSPX-[0-9A-Za-z_-]{10,}$/,
  /^ya29\.[0-9A-Za-z_.-]{20,}$/,
  /^1\/\/[0-9A-Za-z_.-]{20,}$/,
];

/** UI / A11y / Responsive Thresholds from DESIGN_SYSTEM.md & TEST_INFRA.md. */
export const UI_THRESHOLDS = {
  MIN_FONT_SIZE_PX: 11,
  MIN_TOUCH_TARGET_PX: 44,
  MIN_WCAG_AA_NORMAL_CONTRAST: 4.5,
  MIN_WCAG_AA_LARGE_CONTRAST: 3.0,
} as const;
