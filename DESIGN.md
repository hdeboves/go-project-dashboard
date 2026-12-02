# DESIGN.md — GO L'Intrus Design System

> Spécification visuelle et ergonomique de référence pour **GO L'Intrus** (pilotage de projets, budgets, factures & livrables pour GamersOrigin & L'Intrus · Next.js 16 + Tailwind CSS v4).
> Direction : **Google Project Management App (Material Design 3 Tonal Surfaces)** × **Linear** (chrome silencieux, mode sombre précis, clavier d'abord `⌘K`) × **Pennylane** (fiabilité financière, chiffres alignés en `tabular-nums`, signalisation sémantique stricte).

---

## 1. Principes directeurs

1. **Architecture 3-panneaux façon Google Project App.**
   - **Rail gauche ancré** (`AppShell`) : navigation portefeuille (`Vue d'ensemble`), `+ Nouveau projet`, `ProjectSwitcherCombobox`, sections métier groupées (Pilotage, Finance & Docs, Livrables Client, Administration).
   - **Topbar + Omnibox (`⌘K`)** : barre de recherche unifiée avec filtres rapides (`Projets`, `Tâches`, `Budget`, `Drive`, `Workspace`), contexte projet actif, cloche notifications et bascule thème.
   - **Panneau contextuel Google Workspace (`WorkspaceSidePanel` / `SideSheet`)** : tiroir latéral droit non bloquant sur desktop (bottom sheet sur mobile `< md`) regroupant les accès rapides Drive `01..06` & `[EXT]`, brouillons/scans Gmail, événements Calendar et Smart Chips Docs/Sheets/Slides sans quitter l'écran courant.
2. **Surfaces tonales M3 & élévation par luminance (`1px`).** En clair comme en sombre, chaque niveau de surface s'appuie sur la hiérarchie unifiée `--go-*` (`--go-bg` → `--go-chrome` → `--go-surface` → `--go-surface-subtle` → `--go-surface-elevated`) avec bordures fines (`--go-border`, `--go-border-strong`), sans dissonance `#111216`/`#111827`.
3. **Un seul accent interactif (`Indigo`) & sémantique stricte.** `--go-primary` (`#4F46E5` clair / `#818CF8` sombre, `--go-primary-solid: #4F46E5` pour les remplissages bouton) porte les CTA primaires, onglets actifs, liens et anneaux de focus. `rose-600` / `--go-danger` est **strictement réservé** au danger, aux retards, aux dépassements `> 100 %`, aux conflits CP et aux suppressions.
4. **Précision financière & règle des 4 états budgétaires (R4).** Tous les montants (`€` 100 % HT), pourcentages (`%`), codes projet (`CP 326018`), compteurs et dates utilisent `.go-tabular` (`font-mono tabular-nums`) :
   - **`< 90 %`** : Sain (`--go-success`, Émeraude).
   - **`90 % ≤ x < 100 %`** : Vigilance (`--go-warning`, Ambre).
   - **`100 %` exact (en centimes)** : **`Soldé 100 %`** (`--go-success`, Émeraude, **aucune alerte**).
   - **`> 100 %`** : Dépassement (`--go-danger`, Rose/Rouge).
5. **Micro-interactions sobres & accessibilité AA.** Durées `120–200ms`, courbe `cubic-bezier(0.22, 1, 0.36, 1)`, respect strict de `prefers-reduced-motion: reduce)`, plancher typographique **`>= 11px`** pour tout texte informatif, contraste WCAG 2.1 AA **`>= 4.5:1`** et **zéro débordement horizontal sur mobile `390px`**.

---

## 2. Système de couleurs unifié (`--go-*` dans `src/app/globals.css`)

| Variable CSS | Light | Dark | Contraste AA | Usage strict |
| :--- | :--- | :--- | :--- | :--- |
| `--go-bg` | `#F7F7F9` | `#09090B` | Canvas L0 | Fond de page global (`body`, `.go-studio-canvas`) |
| `--go-chrome` | `#FFFFFF` | `#0C0D11` | Chrome L1 | Sidebar ancrée & topbar |
| `--go-surface` | `#FFFFFF` | `#111216` | Surface L2 | Cartes, bandes KPI, tableaux, onglets |
| `--go-surface-subtle` | `#F1F2F6` | `#181A21` | Subtle L3 | Champs, en-têtes tableau, survols, fonds tonaux |
| `--go-surface-elevated` | `#FFFFFF` | `#1E2028` | Elevated L4 | `Modal`, `SideSheet`, Command Palette, popovers |
| `--go-border` / `--go-border-strong` | `rgba(15,23,42,0.09)` / `0.16` | `rgba(255,255,255,0.09)` / `0.16` | UI 1px | Séparateurs, bordures cartes, focus/cadres modales |
| `--go-text` | `#09090B` | `#FAFAFA` | **19.90:1 / 17.93:1** | Titres, KPIs, valeurs principales |
| `--go-text-secondary` | `#3F3F46` | `#D4D4D8` | **9.34:1 / 11.76:1** | Texte courant, cellules, labels formulaires |
| `--go-muted` | `#52525B` | `#A1A1AA` | **6.91:1 / 6.34:1** | Métadonnées, dates, aides (remplace `text-slate-400`) |
| `--go-primary` | `#4F46E5` | `#818CF8` | **6.29:1 / 6.27:1** | Liens actifs, icônes actives, anneau de focus |
| `--go-primary-solid` / `-hover` | `#4F46E5` / `#4338CA` | `#4F46E5` / `#4338CA` | **6.29:1 / 7.90:1** | Remplissage CTA primaire (avec texte `#FFFFFF`) |
| `--go-primary-container` / `-on-container` | `#EEF2FF` / `#3730A3` | `#242646` / `#C7D2FE` | **8.88:1 / 9.77:1** | Pilule nav active, bouton `tonal`, sélection |
| `--go-success` / `-container` | `#047857` / `#ECFDF5` | `#34D399` / `#0E2923` | **5.48:1 / 9.74:1** | Sain, `Soldé 100 %` (sans alerte), synchro OK |
| `--go-warning` / `-container` | `#B45309` / `#FFFBEB` | `#FBBF24` / `#2B210D` | **5.02:1 / 11.21:1** | Vigilance 90 %, FNP, URSSAF, `[INT]→[EXT]` |
| `--go-danger` / `-solid` | `#DC2626` / `#DC2626` | `#F87171` / `#E11D48` | **4.83:1 / 6.77:1** sur surface (**4.83:1 / 4.70:1** w/ `#FFF`) | Dépassement `> 100 %`, retard, conflit CP, CTA `danger` |
| `--go-danger-container` / `-on-container` | `#FEF2F2` / `#B91C1C` | `#2E1518` / `#FCA5A5` | **5.91:1 / 8.95:1** | Conteneur et texte sémantique danger (`Badge`, `WorkspaceChip`) |
| `--go-brand-go` / `--go-brand-intrus` | `#E11D48` / `#7C3AED` | `#FB7185` / `#A78BFA` | **4.70:1 / 5.70:1** | Badges entité GamersOrigin / L'Intrus uniquement |

---

## 3. Typographie, Composants Partagés & Accessibilité

- **Sans-serif UI :** `Plus Jakarta Sans` (`--font-sans`) · **Monospace financier :** `JetBrains Mono` (`--font-mono`).
- **Plancher typographique :** minimum `11px` (`text-[11px]`) sur tous les badges, métadonnées et légendes (zéro `text-[9px]` / `text-[10px]` informatif).
- **Primitives UI (`src/components/ui/*`) :** `Button`, `IconButton`, `Badge`, `Card`, `Input`, `Select`, `Textarea`, `ConfirmDialog`, `EmptyState`, `Skeleton`, `Tabs`, `WorkspaceChip` (`drive | gmail | calendar | docs | sheets | slides`), `SideSheet`, `Modal` (`z-[60]`), `PdfPreviewModal`.
- **Responsive `390px` :** cibles tactiles `>= 44px` sur mobile, tableaux denses transformés en cartes/accordéons sous `md`, onglets horizontaux `.no-scrollbar` sans débordement du viewport.
- **Clavier :** `:focus-visible` (`2px solid var(--go-primary)`), `aria-label` obligatoire sur tout `IconButton`, `Escape` + focus trap sur `Modal`, `ConfirmDialog` et `SideSheet`.

---

## 4. Règles anti-clichés & Garde-fous

1. Jamais de CTA positif ou onglet actif en `rose-600` (réservé au danger/dépassement).
2. Jamais de `bg-[#111827]` ou `text-slate-400` brut dans les nouveaux composants : passer par les tokens `--go-*` / `@theme inline`.
3. Pas de double sélecteur de projet redondant sur desktop lorsque la sidebar est ouverte.
4. Toujours proposer un `Annuler` dans les toasts sur les actions rapides (archivage, clôture tâche).
5. Aucun verrou R4 contourné visuellement : `VERROU 02.1` (jamais synchronisé en continu vers `[EXT]`), `PROD IMMUABLE`, Gmail strictement `Draft-First`, factures 100 % HT (zéro TVA/TTC).
