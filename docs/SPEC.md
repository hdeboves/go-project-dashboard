# Spécification Produit — GO L'Intrus (`GamersOrigin` & `L'Intrus`)

> **Statut :** `Refonte Google Project App & Unification Google Workspace (M1–M5)`  
> **Dernière mise à jour :** 2026-12-02  
> **Paradigme cible :** Application de gestion de projet inspirée de **Google Workspace** (shell 3 panneaux, Omnibox `⌘K`, Smart Chips contextuels Drive/Gmail/Calendar/Docs/Sheets/Slides), **Linear** (clavier & vélocité) et **Pennylane** (rigueur comptable 100 % HT & marges temps réel).

---

## 1. Objectif du produit
- **Concept :** Cockpit opérationnel et financier tout-en-un pour piloter les productions créatives, gaming, vidéo et événementielles de bout en bout (du kick-off au bilan client final), unifiant **Google Workspace** (Drive `01..06`, Gmail Draft-First, Calendar, Docs, Sheets, Slides), **Gemini IA** et **Krisp**.
- **Public cible :**
  - **Chefs de projet (10–20 personnes)** des agences **GamersOrigin** et **L'Intrus** (jeux Fortnite/Roblox, vidéos YouTube & influence, production créative/social, événements, sponsoring).
  - **Service Comptabilité / Finance** (réception Pennylane, contrôle attestations URSSAF > 3 000 €, suivi marges).
  - **Direction d'agence / Admins** (portefeuille multi-agences, charge équipe, sauvegardes, audit).
- **Proposition de valeur :** Réduire les changements d'écran grâce au panneau contextuel Workspace, aux aperçus PDF/Docs/Slides inline et à la saisie directe (Fiche Projet, `BudgetLineSelector`, pont Krisp → Tâches → Weekly).

---

## 2. Règles métier structurantes (Non négociables — R4)
1. **Bi-agence native (`GamersOrigin` & `L'Intrus`) :**
   - Chaque projet est rattaché à une entité juridique (`GAMERSORIGIN` ou `LINTRUS`).
   - Les livrables clients (Slides Weekly, brouillons Gmail client, Google Docs CR Krisp, Google Calendar, exports CSV) et le routage comptable (inbox Pennylane, CC obligatoires, Shared Drive) s'adaptent dynamiquement à l'entité du projet.
   - À l'extraction PDF de factures, `GamersOrigin` et `L'Intrus` sont **toujours** le client/destinataire, jamais le prestataire.
2. **Factures fournisseurs — 100 % HT & Zéro TVA :**
   - Seul le **Montant HT (€)** est extrait, vérifié, modifié (`PATCH`) et imputé dans le budget (`postOpTotalHt`). `tvaAmount = 0` et `amountTtc = amountHt` sont imposés de manière inconditionnelle côté backend (`ingest.ts`, `scan-job.ts`, `validate.ts`, `PATCH invoices`) et côté UI (aucun champ TVA/TTC).
   - **Numérotation séquentielle automatique à partir de `1`** (`1`, `2`, `3`…) par projet : nomenclature Drive et pièce jointe **`<N° séquentiel>_<CodeProjet(s)>_<Prestataire>_<DateÉmission>.pdf`** (la référence fournisseur du PDF est conservée pour la détection de doublons).
   - **Isolation par utilisateur :** toute facture en cours de vérification (`PENDING_VALIDATION` / `CONFLICT_BLOCKED`) n'est visible, modifiable et supprimable que par son déposant ; OAuth Google strictement isolé par utilisateur sur les routes interactives (`412 GOOGLE_NOT_CONNECTED` si non connecté, sans fuite cross-utilisateur).
   - **Conformité comptable :** rappel + dépôt Drive d'attestation de vigilance URSSAF pour toute facture **> 3 000 €** ; support mono et multi-CP ; **1 brouillon Gmail strict par facture** (`Draft-First`, jamais d'envoi automatique) vers Pennylane + CC obligatoires (`s.aslam@gamersorigin.com`, `louis.berody@gamersorigin.com`) + rôle `COMPTA` + collaborateurs du projet.
3. **Seuils budgétaires stricts :**
   - `< 90 %` : état sain (Émeraude).
   - `90 % ≤ ratio < 100 %` : **Vigilance 90 %** (Ambre).
   - **`100 %` exact (en centimes)** : **`Soldé 100 %`** (Émeraude, **sans alerte**).
   - **`> 100 %`** : **Dépassement** (Rose/Rouge).
4. **Isolation Drive, Rétroplanning `002.1` & `PROD` immuable :**
   - **Rétroplanning (`002.1` / `02.1`) :** jamais synchronisé en continu vers `[EXT]` (`NO_PERMANENT_EXT_SYNC`) ; seul l'export PDF ponctuel explicite (`export-once`) est autorisé.
   - **Dossiers `PROD` historiques :** strictement immuables (`PROD_IMMUTABLE_IDS` + contrôle d'ascendance `SandboxGuard`).
   - **Gmail :** strictement **Draft-First** (`users.drafts.create` uniquement, zéro scope/appel `gmail.send`).
   - **Barrière CP & `[INT]` / `[EXT]` :** tout document mentionnant un autre Code Projet déclenche un blocage `409 CP_CONFLICT`, et aucun fichier `[INT]` ne passe côté `[EXT]` sans validation humaine.

---

## 3. Capacités livrées & Chantiers de refonte

### Socle produit en place (Vagues 0–3 + évolutions jusqu'à `4a7ead3`)
- [x] **Cockpit & Fiche Projet (`/`) :** dépôt PDF factures & devis par glisser-déposer, visionneuse Pennylane en 2 étapes, **Fiche Projet** structurée (`ProjectFicheCard` modes compact/complet : contexte, contacts client/agence, specs, liens Drive/Sheet/Slides, équipe), tâches du jour avec complétion optimiste + Undo 5s, diorama 3D studio (`Studio3DDiorama`, rendu repliable pour prioriser l'action au-dessus de la ligne de flottaison).
- [x] **Portefeuille Multi-Projets (`/projects`) :** création rapide 30s avec clonage, catégorie `PROD_CREA`, archivage, partage (`OWNER` / `EDITOR` / `VIEWER`), 4 rôles globaux (`ADMIN`, `CHEF_DE_PROJET`, `COMPTA`, `MEMBER`).
- [x] **Budget, Devis & Pipeline Factures (`/budget`) :** suivi Pre-Op / Engagé réel (devis acceptés) / Post-Op, radar Factures Manquantes (FNP), import Excel, OCR devis PDF, **`BudgetLineSelector`** sans menu déroulant complexe (tuiles par famille + recherche + création rapide de poste), aperçu PDF inline Drive `01.3`.
- [x] **Rétroplanning & Vue « Mes Tâches » (`/retroplanning` & `/retroplanning?mine=1`) :** la vue transverse multi-projets « Mes tâches » est servie nativement via **`/retroplanning?mine=1`** (pas de route `/my-tasks` séparée), avec Liste / Kanban / Gantt, décalage sélectif/rétro-calcul hors week-ends, Veille IA Gmail & Snapshots 14j.
- [x] **Drive Explorer (`/drive`) :** arborescence normalisée avec préfixes **`01..06`** (`01. Budget`, `02. Planning`, `03. Weeklys`, `04. Prod`, `05. Talents`, `06. Reporting`), publication `[INT] → [EXT]`, verrou `02.1` explicite, dossiers `PROD` immuables, aperçu inline.
- [x] **Comptes rendus Krisp (`/meetings`), Agenda (`/calendar`), Weeklys (`/weeklys`) & Reporting (`/reporting`) :** webhook Krisp → tâches sans doublon, agenda agence multi-projets (strictement sur agenda secondaire, jamais `primary`), génération Weekly Slides + brouillon Gmail client, consolidation Fortnite + Influence + Slides bilan (`06.x`).
- [x] **Administration (`/team`, `/profile`, `/settings`) :** charge équipe, Coffre Prestataires URSSAF 6 mois, audit log, sauvegardes hebdomadaires, profil & avatars, configuration intégrations.

### Refonte « Google Project App » & Unification Workspace (M1–M5)
- **M1 (Fondations & Design System) :** tokens unifiés `--go-*` Light/Dark WCAG AA, documentation synchronisée, bibliothèque atomique complète `src/components/ui/*` (`Button`, `Badge`, `Card`, `Tabs`, `SideSheet`, `WorkspaceChip`, `ConfirmDialog`, `Modal`/`PdfPreviewModal` durcis), fermeture des écarts R4 backend (100 % HT, isolation OAuth) et socle de tests Vitest vert.
- **M2 (Shell 3-panneaux, `DocsAdapter` & Workspace Hub) :** `DocsAdapter`, API `/api/projects/[id]/workspace-summary`, refonte `AppShell` + Omnibox `⌘K` + `WorkspaceSidePanel` contextuel + `WorkspaceSmartChip`, déduplication `ShellContext`, refonte `/projects`, `/team`, `/profile`, `/settings`.
- **M3 (Cockpit, Drive & Meetings) :** refonte `/`, `/drive` (split explorer 3 zones + aperçu inline), `/meetings` (liaison Google Doc `02.3` + pré-remplissage Weekly).
- **M4 (Budget, Devis & Pipeline Factures 100 % HT) :** alignement KPI 90 % / `Soldé 100 %` / `> 100 %`, tableau responsive `390px`, Smart Chip Sheet `01.1`, flux Gmail Draft-First unifié avec lien direct `#drafts`.
- **M5 (Rétroplanning, Calendar Live, Weeklys & Reporting) :** barre de filtres persistante, planification 1-clic vers Google Calendar, événements live `CalendarAdapter.listEvents`, brouillons HTML Weekly pré-remplis, pipeline Reporting 4 étapes (`06.1`→`06.2`→`06.3`→`[EXT.04]`).

---

## 4. Arborescence des pages et parcours clés

| Route | Titre onglet (`%s · GO L'Intrus`) | Rôle de la page | Accès | Action principale (< 20s) |
| :--- | :--- | :--- | :--- | :--- |
| `/` | `Cockpit projet` | Vue du jour + Fiche Projet + actions rapides | Privé (membre) | Déposer & vérifier une facture HT, consulter la Fiche Projet, cocher ses tâches |
| `/projects` | `Tous les projets` | Portefeuille consolidé GO + L'Intrus | Privé (filtré user/Admin) | Lancer un projet en 30s, filtrer par entité/CP/santé, ouvrir un projet |
| `/retroplanning` | `Tâches & Planning` | Liste / Kanban / Gantt + Veille IA + Snapshots | Privé (membre) | Mettre à jour statuts/dates en 1 clic, décaler une phase, planifier sur Calendar |
| `/retroplanning?mine=1` | `Mes tâches` | Vue transverse multi-projets assignée à l'utilisateur | Privé (user) | Traiter ses priorités du matin sans changer de projet |
| `/budget` | `Budget & Factures` | Pre-Op / Engagé / Post-Op, Devis, Factures 100 % HT | Privé (membre) | Contrôler la marge, lier devis↔factures via `BudgetLineSelector`, importer Excel |
| `/drive` | `Fichiers Drive` | Explorateur `01..06` & publication `[INT] → [EXT]` | Privé (membre) | Prévisualiser, uploader et publier les livrables validés (hors verrou `02.1`) |
| `/meetings` | `Comptes rendus` | CR Krisp, Google Doc `02.3` & saisie rapide → tâches | Privé (membre) | Convertir les actions d'un CR en tâches rétroplanning (sans doublon) |
| `/calendar` | `Agenda & Rappels` | Événements Calendar live, jalons & agenda agence | Privé (membre) | Synchroniser les rappels J-X sur l'agenda secondaire dédié |
| `/weeklys` | `Weeklys clients` | Préparation Slides `03.2` + brouillon HTML Gmail | Privé (membre) | Pré-remplir depuis Planning + CR Krisp et générer Slides + brouillon |
| `/reporting` | `Reporting bilan` | Consolidation Fortnite + Influence + Slides `06.x` | Privé (membre) | Importer stats/captures et générer le bilan client |
| `/team` | `Équipe & Administration` | Annuaire, rôles, charge, Coffre URSSAF, modèles, backups, audit | Privé (`ADMIN` pour admin) | Gérer les rôles, la charge équipe, les attestations et les sauvegardes |
| `/profile` | `Mon profil` | Session, infos collaborateur, avatar | Privé (user) | Mettre à jour son profil et son avatar |
| `/settings` | `Paramètres` | Connexion Google OAuth, Gemini, Krisp, config entités | Privé (`ADMIN`) | Connecter/diagnostiquer Google Workspace et les intégrations |
