# Design System — GO L'Intrus (`GamersOrigin` & `L'Intrus`)

> **Statut :** `Refonte Google Project App — Socle M1 Consolidé`  
> **Dernière mise à jour :** 2026-12-02  
> **Accessibilité cible :** WCAG 2.1 AA strict (`>= 4.5:1` texte normal, `>= 3.0:1` texte large & UI, plancher typographique `>= 11px`, focus clavier visible partout, cibles tactiles `>= 44px` sur mobile `390px`).

---

## 1. Direction visuelle & Principes ergonomiques
- **Paradigme « Google Project Management App » :** Surfaces tonales **Material Design 3** × précision clavier **Linear** × rigueur financière **Pennylane** (`tabular-nums`, split-screen PDF) × fluidité **Google Workspace** (Drive, Gmail Draft-First, Calendar, Docs, Sheets, Slides intégrés en contexte via `WorkspaceChip` et `SideSheet`).
- **Règle d'or chromatique :**
  - **1 seule couleur d'action primaire :** **Indigo** (`--go-primary` `#4F46E5` clair / `#818CF8` sombre, `--go-primary-solid` `#4F46E5`) pour les CTA principaux, liens, onglets actifs et anneaux de focus.
  - **Le Rouge / Rose est exclusivement sémantique Danger** (`--go-danger`, dépassements `> 100 %`, retards, conflits CP, suppressions) — jamais pour un bouton « Valider » ou « Créer ».
  - **4 états budgétaires stricts (R4) :** `< 90 %` sain (`--go-success`), `90 % ≤ x < 100 %` vigilance (`--go-warning`), **`100 %` exact = `Soldé 100 %`** (`--go-success`, **sans alerte**), `> 100 %` dépassement (`--go-danger`).
  - **Identité bi-agence dissociée :** badge **GamersOrigin** (`--go-brand-go`: `#E11D48`), badge **L'Intrus** (`--go-brand-intrus`: `#7C3AED`).

---

## 2. Tokens unifiés (`src/app/globals.css` → `:root` / `.dark` & `@theme inline`)

| Variable `--go-*` | Alias `@theme inline` | Mode Clair | Mode Sombre | Contraste AA vérifié | Usage strict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `--go-bg` | `--color-bg` | `#F7F7F9` | `#09090B` | Canvas L0 | Fond global de l'application |
| `--go-chrome` | `--color-chrome` | `#FFFFFF` | `#0C0D11` | Chrome L1 | Sidebar & topbar |
| `--go-surface` | `--color-surface` | `#FFFFFF` | `#111216` | Surface L2 | Cartes, tableaux, onglets |
| `--go-surface-subtle` | `--color-surface-subtle` | `#F1F2F6` | `#181A21` | Subtle L3 | Fonds de champs, survols, en-têtes tableaux |
| `--go-surface-elevated` | `--color-surface-elevated` | `#FFFFFF` | `#1E2028` | Elevated L4 | `Modal`, `SideSheet`, Command Palette, popovers |
| `--go-border` / `-strong` | `--color-border` / `-strong` | `rgba(15,23,42,0.09)` / `0.16` | `rgba(255,255,255,0.09)` / `0.16` | UI 1px | Bordures cartes, inputs, modales |
| `--go-text` | `--color-text-primary` | `#09090B` | `#FAFAFA` | **19.90:1 / 17.93:1** | Titres, KPIs, valeurs principales |
| `--go-text-secondary` | `--color-text-secondary` | `#3F3F46` | `#D4D4D8` | **9.34:1 / 11.76:1** | Corps de texte, labels formulaires |
| `--go-muted` | `--color-text-muted` | `#52525B` | `#A1A1AA` | **6.91:1 / 6.34:1** | Métadonnées, dates, hints *(remplace `text-slate-400`)* |
| `--go-primary` | `--color-primary` | `#4F46E5` | `#818CF8` | **6.29:1 / 6.27:1** | Liens actifs, icônes, focus ring |
| `--go-primary-solid` | `--color-primary-solid` | `#4F46E5` | `#4F46E5` | **6.29:1 (avec `#FFF`)** | Remplissage CTA primaire |
| `--go-primary-hover` | `--color-primary-hover` | `#4338CA` | `#4338CA` | **7.90:1 (avec `#FFF`)** | Survol CTA primaire |
| `--go-primary-container` | `--color-primary-container` | `#EEF2FF` | `#242646` | — | Fond pilule active / bouton `tonal` |
| `--go-primary-on-container` | `--color-primary-on-container` | `#3730A3` | `#C7D2FE` | **8.88:1 / 9.77:1** | Texte/icône sur `--go-primary-container` |
| `--go-success` | `--color-success` | `#047857` | `#34D399` | **5.48:1 / 9.74:1** | Validé, `Soldé 100 %`, marge saine |
| `--go-warning` | `--color-warning` | `#B45309` | `#FBBF24` | **5.02:1 / 11.21:1** | Vigilance 90 %, URSSAF, FNP, `[INT]→[EXT]` |
| `--go-danger` | `--color-danger` | `#DC2626` | `#F87171` | **4.83:1 / 6.77:1** (sur surface) | Erreurs, retards, dépassement `> 100 %`, danger |
| `--go-danger-solid` | `--color-danger-solid` | `#DC2626` | `#E11D48` | **4.83:1 / 4.70:1** (avec `#FFF`) | Remplissage CTA `danger` (`Button`, `IconButton`) |
| `--go-danger-container` | `--color-danger-container` | `#FEF2F2` | `#2E1518` | — | Fond badge / chip danger |
| `--go-danger-on-container` | `--color-danger-on-container` | `#B91C1C` | `#FCA5A5` | **5.91:1 / 8.95:1** | Texte/icône sur `--go-danger-container` |
| `--go-brand-go` | `--color-brand-go` | `#E11D48` | `#FB7185` | **4.70:1 / 6.95:1** | Exclusivement entité GamersOrigin |
| `--go-brand-intrus` | `--color-brand-intrus` | `#7C3AED` | `#A78BFA` | **5.70:1 / 6.88:1** | Exclusivement entité L'Intrus |

---

## 3. Typographie, Espacements, Rayons & Z-Index
- **Polices :** `Plus Jakarta Sans` (`--font-sans`) + `JetBrains Mono` (`--font-mono`) avec `.go-tabular` (`tabular-nums`) sur **tous** les montants HT, pourcentages, compteurs et codes projet.
- **Échelle typographique (zéro texte critique sous `11px`) :**
  - `H1` page : `text-2xl font-bold tracking-tight` (`24px`, unique par page)
  - `H2` section : `text-sm font-bold` (`14px`) ou `text-base font-semibold` (`16px`)
  - Corps & tableaux : `text-xs` (`12px`) à `text-sm` (`14px`)
  - Métadonnées / badges : `text-[11px]` minimum (supprimer tout `text-[10px]` / `text-[9px]` informatif)
- **Rayons normés :**
  - Boutons, inputs, selects, menus : `rounded-lg` (`8px`) · Chips Workspace : `rounded-xl` (`12px`)
  - Cartes, sections, modales, tiroirs : `rounded-2xl` (`16px`)
  - Badges / pills : `rounded-full`
- **Largeurs de conteneur :**
  - Cockpit & formulaires : `max-w-7xl` (`1280px`)
  - Vues denses (Budget, Rétroplanning Gantt, Portefeuille Projets) : `max-w-[1600px]`
- **Échelle Z-Index (anti-collision modale / tiroir / toast / popover) :**
  - `z-20` : En-têtes sticky tableaux/Gantt
  - `z-30` : Topbar
  - `z-40` : Drawer sidebar mobile
  - `z-50` : Popovers & Dropdowns (Cloche notifications, Switcher projet)
  - `z-[60]` : `Modal`, `ConfirmDialog`, `SideSheet`, Command Palette, Visionneuse Factures
  - `z-[70]` : `ToastContainer` (toujours au-dessus des modales)
- **Focus & Motion :**
  - Interdiction de `focus:outline-none` nu → toujours `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--go-primary)] focus-visible:ring-offset-2`.
  - Respect strict de `@media (prefers-reduced-motion: reduce)` et de `prefers-color-scheme`.

---

## 4. Responsive & Mobile Terrain (`390px` vs `1440px`)
- **Zéro débordement horizontal à `390px` :** grilles adaptatives, onglets horizontaux `.no-scrollbar`, tableaux convertis en cartes/accordéons sous `md`.
- **`SideSheet` :** tiroir droit (`md:w-[440px]`) sur desktop `>= md` ; bottom sheet (`inset-x-0 bottom-0 max-h-[88vh] rounded-t-2xl`) avec poignée mobile sous `md`.
- **Popovers droite (`NotificationBell`) :** `fixed inset-x-3 top-14 w-auto sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96`.
- **Toasts (`ToastContainer`) :** `fixed inset-x-4 bottom-4 z-[70] sm:left-auto sm:right-5 sm:bottom-5 sm:w-96`.
- **Cibles tactiles :** minimum `32–36px` desktop et `>= 44px` sur actions mobiles principales.

---

## 5. Composants atomiques (`src/components/ui/*`)
- [x] `cn.ts` — Utilitaire de composition de classes sans dépendance externe
- [x] `Button.tsx` — Variantes `primary | secondary | ghost | danger | tonal`, tailles `sm | md | lg`, `loading` (`aria-busy`), `icon` & `iconPosition`
- [x] `IconButton.tsx` — `aria-label` obligatoire dans le type TS, cibles `sm (32px) | md (36px) | lg (44px)`, `loading`
- [x] `Badge.tsx` — Tones `neutral | primary | success | warning | danger | brand-go | brand-intrus`, tailles `sm | md`, `dot`, `icon`
- [x] `Card.tsx` — Variantes `default | elevated | outlined | interactive`, `padding: none | sm | md | lg`, `as`, plus `CardHeader`, `CardBody`, `CardFooter`
- [x] `Input.tsx`, `Select.tsx`, `Textarea.tsx` — Liaison `htmlFor`/`id` via `useId()`, `aria-invalid`, `aria-describedby`, erreur `role="alert"`
- [x] `ConfirmDialog.tsx` — Modale de confirmation accessible (`danger | primary | warning`), remplace `window.confirm()`
- [x] `EmptyState.tsx` — État vide tonal actionnable (`icon`, `title`, `description`, `action`, `compact`)
- [x] `Skeleton.tsx` — Shimmer `.go-skeleton` (`rounded: sm | md | lg | full`) + `SkeletonCard`
- [x] `Tabs.tsx` — `role="tablist"` / `role="tab"`, navigation clavier (`ArrowLeft/Right/Home/End`), variantes `underline | segmented`, badge `tabular-nums`
- [x] `WorkspaceChip.tsx` — Smart Chip unifié pour les 6 apps Google Workspace (`drive | gmail | calendar | docs | sheets | slides`) et 5 états (`neutral | success | warning | danger | locked` avec cadenas R4 `VERROU 02.1` / `PROD IMMUABLE`), actions `onPreview`, `href`, `onAction`
- [x] `SideSheet.tsx` — Tiroir latéral desktop / bottom sheet mobile (`z-[60]`), focus trap, `Escape`, scroll lock
- [x] `Modal.tsx` — Durci sur tokens `--go-surface-elevated` / `--go-border-strong` et `z-[60]` (zéro `bg-[#111827]`)
- [x] `PdfPreviewModal.tsx` — Durci avec `<Skeleton>` de chargement `onLoad`, bouton direct **Télécharger**, lien **Drive** et **Ouvrir**
- [x] `index.ts` — Barrel export unifié `@/components/ui`
