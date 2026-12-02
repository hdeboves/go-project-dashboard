# Plan d'Exécution & Suivi des Tâches — GO L'Intrus

> Statut global : **Socle Vagues 0–3 + évolutions jusqu'à `4a7ead3` en production · Refonte Google Project App (M1–M5) en cours**.

## Vagues 0 à 3 & Évolutions Socle (`Terminé` — commits jusqu'à `4a7ead3`)
- [x] `QA-1`..`QA-6`, `FE-3` : Correction 404 tâches Cockpit + Undo 5s, suppression `EROFS` Vercel, verrou atomique `VALIDATING`, `Project.nextInvoiceSeq`, timezone `Europe/Paris`, boundaries Next.js.
- [x] `BE-1`..`BE-7`, `SEO-1`, `FE-2` : Auth Google Workspace, `GoogleConnection.userId`, `assertProjectAccess` sur `/api/projects/[id]/*`, `NotificationRead` par utilisateur, `User.lastActiveProjectId`, `ShellContext`.
- [x] `UI-1`..`UI-3` : Socle Indigo, `<Modal>`, `NotificationBell` mobile, `ProjectSwitcherCombobox`, `CommandPalette` clavier.
- [x] `PROD-1` *(livré via `/retroplanning?mine=1`)* : Vue transverse « Mes Tâches » multi-projets filtrée via `/retroplanning?mine=1` + `ownerUserId` (la route séparée `/my-tasks` a été supprimée en `c1e5e95`).
- [x] `PROD-2`..`PROD-8`, `QA-7` : Visionneuse factures Pennylane 2 étapes, OCR Devis, Engagé réel + FNP, pont Krisp → Tâches → Weekly, Wizard 30s + clonage, Agenda Agence (`/calendar`), Charge Équipe & Coffre URSSAF (`/team`).
- [x] **Évolutions post-Vague 3 (`5d668b9`..`4a7ead3`) :**
  - **Fiche Projet** (`ProjectFicheCard` compact/complet sur Cockpit, `ficheJson`, contacts & specs).
  - **`BudgetLineSelector`** (tuiles par famille + recherche + création rapide sans dropdown géant).
  - **Drive `01..06`** (préfixes numériques + renommage in-place + aperçu PDF Drive `01.3` inline).
  - **Diorama 3D Studio** (`Studio3DDiorama`) & affinements calibres rétroplanning + emails compta sans adresses fantômes.

---

## Refonte « Google Project App » & Unification Workspace (Actif)

| Milestone | Périmètre | Statut |
| :--- | :--- | :--- |
| **M1 — Fondations, Baseline, R4 & Design System Core** | Restauration deps (`unpdf`, `@vercel/schedules`), harness Vitest SQLite (`vitest.global-setup.ts`), fermeture R4 100 % HT (`ingest`, `scan-job`, `validate`, `PATCH`), isolation OAuth (`oauth.ts`), tokens `--go-*` WCAG AA (`globals.css`), réconciliation docs (`DESIGN.md`, `docs/*`), bibliothèque `src/components/ui/*` complète | `IN_PROGRESS` |
| **M2 — Shell 3-panneaux, `DocsAdapter` & Portefeuille/Admin** | `src/lib/google/docs.ts`, `/api/projects/[id]/workspace-summary`, refonte `AppShell` + Omnibox `⌘K` + `WorkspaceSidePanel` + `WorkspaceSmartChip`, déduplication `ShellContext`, refonte `/projects`, `/team`, `/profile`, `/settings` | `PLANNED` |
| **M3 — Cockpit, Drive Explorer & Meetings Docs** | Refonte `/` (actions prioritaires + Workspace Hub au-dessus de la ligne de flottaison), `/drive` (split explorer 3 zones, verrous `02.1` & `PROD`), `/meetings` (Google Doc `02.3` + pont Weekly) | `PLANNED` |
| **M4 — Budget, Devis & Pipeline Factures 100 % HT** | KPI budget (90 % ambre, `Soldé 100 %` émeraude sans alerte, `> 100 %` rose), tableau responsive `390px`, Smart Chip Sheet `01.1`, flux Gmail Draft-First unifié | `PLANNED` |
| **M5 — Rétroplanning, Calendar Live, Weeklys & Reporting** | Filtres persistants, planification 1-clic Calendar, `CalendarAdapter.listEvents` live, brouillons HTML Weekly, pipeline Reporting 4 étapes (`06.x`) | `PLANNED` |
| **E2E — Suite Opaque-Box** | Tests contractuels & Playwright boîte opaque (Tiers 1–4 + règles R4) | `IN_PROGRESS` |
| **FM — Livraison Production Vercel & Grille UI/UX** | `tsc`/`eslint`/`vitest`/`next build` verts, push `origin/main`, vérification live `https://go-project-dashboard.vercel.app`, durcissement Tier 5, évaluation UI/UX indépendante | `PLANNED` |
