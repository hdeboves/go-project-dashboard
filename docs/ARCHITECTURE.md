# Architecture Technique — GO L'Intrus (`GamersOrigin` & `L'Intrus`)

> **Statut :** `Refonte Google Project App — Socle M1 Consolidé (Vercel / PostgreSQL)`  
> **Dernière mise à jour :** 2026-12-02

---

## 1. Stack technique
- **Framework :** Next.js `16.4.6` (App Router, Turbopack) + React `19.3.1` + TypeScript `5.9`
- **Styling :** Tailwind CSS v4 (`@tailwindcss/postcss`), tokens unifiés `--go-*` + `@theme inline`, icônes `lucide-react`
- **Base de données / ORM :** PostgreSQL (Neon / managé) + Prisma `6.19.3` (22 modèles)
- **Validation :** Zod `4.3.6`
- **Intégrations :** Google Workspace (`googleapis` — Drive, Sheets, Slides, Gmail, Calendar, Docs), Gemini (`@google/genai`), extraction PDF locale (`unpdf`), Excel (`exceljs`), Krisp Webhook, Vercel Schedules (`@vercel/schedules`)
- **Stockage fichiers :** Google Drive + colonnes `Bytes?` Postgres (`Invoice.pdfData` / `vigilancePdfData` purgées après upload Drive)
- **Tests :**
  - Unitaires & Intégration : Vitest `5.1.1` avec `vitest.global-setup.ts` générant un client Prisma SQLite isolé (`node_modules/.prisma/test-client`) sans altérer `prisma/schema.prisma` (`provider = "postgresql"`)
  - Opaque-Box E2E : Playwright `1.65.1` (`tests/e2e-opaque/`) ciblant la production déployée
- **Déploiement :** Vercel Serverless (`origin/main` → auto-deploy sur `https://go-project-dashboard.vercel.app`)

---

## 2. Arborescence du projet
```text
.agent/
  rules/global-rules.md         # Règles verrouillage périmètres & règles R4
  workflows/                    # Guides architecte / design / qa
docs/
  SPEC.md                       # Spécification produit bi-agence GO & L'Intrus
  ARCHITECTURE.md               # Ce document (schéma, contrats API, sécurité)
  DESIGN_SYSTEM.md              # Tokens --go-* / @theme inline, WCAG AA, UI primitives
  TASKS.md                      # Suivi Vagues 0–3 + Refonte Google Project App M1–M5
prisma/
  schema.prisma                 # Schéma PostgreSQL (22 modèles)
src/
  app/
    page.tsx                    # Cockpit projet + Fiche Projet (SSR)
    globals.css                 # Tokens --go-* Light/Dark & surfaces M3
    [projects|budget|retroplanning|drive|meetings|calendar|weeklys|reporting|team|profile|settings]/
    api/                        # 54+ routes API REST
  components/
    AppShell.tsx                # Shell 3-panneaux (Rail gauche + Topbar Omnibox + Drawer Workspace)
    ShellContext.tsx            # Contexte shell partagé (source unique pour /api/shell/status)
    ui/                         # Bibliothèque atomique complète : cn, Button, IconButton, Badge, Card,
                                # Input, Select, Textarea, ConfirmDialog, EmptyState, Skeleton,
                                # Tabs, WorkspaceChip, SideSheet, Modal, PdfPreviewModal, index.ts
    workspace/                  # (M2) WorkspaceSidePanel, WorkspaceSmartChip, WorkspaceQuickBar
    cockpit/ budget/ retroplanning/ calendar/ meetings/ weeklys/ reporting/ templates/
  lib/
    auth/                       # session.ts, roles.ts
    budget/ calendar/ drive/ gemini/ google/ (incl. docs.ts en M2)
    invoices/ isolation/ krisp/ projects/ reporting/ retroplanning/ shared/ templates/ vendors/ weeklys/ backup/
tests/
  unit/                         # Tests unitaires Vitest (m1-* .. m10-*, project-fiche, budget-line-matcher...)
  integration/                  # Tests d'intégration
  doubles/                      # Doubles déterministes in-memory (jamais importés dans src/)
  e2e/                          # Tests Playwright historiques
  e2e-opaque/                   # Suite E2E boîte opaque (Tiers 1–4 + règles R4)
```

---

## 3. Modèle de données (`prisma/schema.prisma` — 22 modèles)

- **Identité, Auth & Configuration :** `AppSetting`, `GoogleConnection`, `User`, `ProjectMember`, `Notification`, `NotificationRead`, `Vendor`, `CategoryTemplate`, `BackupSnapshot`, `AuditLog`
- **Cœur Projet & Drive :** `Project` (incluant `entity`, `category`, `isArchived`, `ficheJson`, `nextInvoiceSeq`, `ownerId`), `DriveNode` (préfixes `01..06` & miroirs `[EXT]`), `SyncStatus`
- **Finance (100 % HT) :** `BudgetLine`, `Quote`, `Invoice` (`uploadedById`, `supplierInvoiceNumber`, `projectCodesJson`, `pdfData`, `vigilanceDriveFileId`, `tvaAmount = 0`, `amountTtc = amountHt`)
- **Planning & Communication :** `RetroTask` (`ownerUserId`), `RetroProposal`, `RetroSnapshot`, `CalendarRule`, `CalendarEvent`, `MeetingNote` (`convertedActionIndexesJson`), `WeeklyReport`
- **Reporting Bilan :** `ReportingRawFile`, `FortniteMetric`, `InfluenceMetric`, `Verbatim`

### Évolutions architecturales clés (M1 → M2)
1. **Isolation OAuth (`src/lib/google/oauth.ts`) :** `resolveGoogleConnection(prisma, userId, options)` empêche tout fallback silencieux vers le `GoogleConnection` d'un autre utilisateur lorsqu'un `userId` interactif est fourni (`412 GOOGLE_NOT_CONNECTED`), tout en autorisant les connexions non liées de même email et les flux système/cron (`userId = null`).
2. **R4 100 % HT Inconditionnel (`ingest.ts`, `scan-job.ts`, `validate.ts`, `PATCH invoices`) :** `tvaAmount = 0` et `amountTtc = amountHt` imposés sur ingestion manuelle, scan Gmail, édition PATCH et validation ; STEP 2 de `validate.ts` exécute la mise à jour Sheets avant de marquer `stepSheetDone = true` dans la transaction afin de préserver la reprise sur erreur Sheets 503.
3. **`ShellContext` (`src/components/ShellContext.tsx`) :** déjà en place ; M2 supprime les appels redondants à `/api/shell/status` dans les workspaces enfants et ajoute `WorkspaceSidePanel` + `/api/projects/[id]/workspace-summary` + `DocsAdapter` (`src/lib/google/docs.ts`).

---

## 4. Contrats d'API critiques & Sécurité

### Format d'erreur uniforme (`src/lib/api-error.ts`)
Toutes les routes passent par `toErrorResponse(err)` :
- `400 VALIDATION_ERROR` (Zod) · `401 UNAUTHORIZED` · `403 FORBIDDEN / PROJECT_ACCESS_DENIED / INVOICE_FORBIDDEN` · `404 NOT_FOUND` · `409 CONFLICT / CP_CONFLICT / VALIDATION_IN_PROGRESS` · `412 PRECONDITION_FAILED` (`GOOGLE_NOT_CONNECTED`, `GOOGLE_TOKEN_EXPIRED`, `GEMINI_KEY_MISSING`) · `413 FILE_TOO_LARGE` · `422 INVALID_PDF_FILE` · `500 INTERNAL_ERROR`.

### Matrice des principaux endpoints & garde-fous
| Méthode | Endpoint | Garde requise | Règles clés |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/shell/status` | Session (ou état minimal) | Retourne `currentUser`, projets visibles, statut Google isolé par utilisateur |
| `GET` | `/api/projects/[id]/workspace-summary` *(M2)* | `assertProjectAccess("VIEW")` | Racine Drive + nœuds clés (`001.1`, `001.3`, `002.1`, `002.3`, `003.2`, `006.2`, `006.3`), drafts Gmail, 5 prochains événements Calendar, verrous R4 |
| `GET/POST` | `/api/projects` | `requireCurrentUser` | `POST` assigne `ownerId` + `entity` (`GAMERSORIGIN` / `LINTRUS`) + arborescence `01..06` |
| `GET/POST` | `/api/projects/[id]/invoices` | `VIEW` / `EDIT` | `GET` strip les blobs binaires ; `POST` numérote `1..N`, 100 % HT (`tvaAmount = 0`) |
| `PATCH/DELETE` | `/api/projects/[id]/invoices/[invoiceId]` | `EDIT` + `assertInvoiceOwnerAccess` | `PATCH` impose `tvaAmount = 0, amountTtc = amountHt` ; `DELETE` bloque si déjà imputé |
| `POST` | `/api/projects/[id]/invoices/[invoiceId]/validate` | `EDIT` + `assertInvoiceOwnerAccess` | Verrou `VALIDATING`, upload Drive `01.3`, cumul HT + Google Sheets atomique, 1 brouillon Gmail strict |
| `POST` | `/api/projects/[id]/drive/export-once` | `EDIT` | Seule exportation PDF ponctuelle autorisée pour `02.1` (règle `NO_PERMANENT_EXT_SYNC`) |
| `POST` | `/api/projects/[id]/calendar/sync-cascades` | `EDIT` | Exclut strictement le calendrier `primary` (`SandboxGuard`) |
| `GET/POST` | `/api/admin/*`, `/api/settings`, `/api/templates` | `requireAdminOrBootstrap` | Fail-closed `401`/`403` |
| `POST` | `/api/integrations/krisp/webhook` | `x-krisp-secret` (timing-safe) | Dédup atomique `(projectId, externalId)` |
