# DESIGN.md — GO L'Intrus Design System

> Spécification visuelle et ergonomique de référence pour **GO L'Intrus** (pilotage de projets, budgets, factures & livrables pour GamersOrigin & L'Intrus · Next.js 16 + Tailwind CSS v4).
> Direction : **Linear** (chrome silencieux, mode sombre précis, clavier d'abord) × **Notion** (respiration, hiérarchie scannable) × **Pennylane** (fiabilité financière, chiffres alignés en `tabular-nums`, signalisation sémantique stricte).

---

## 1. Principes directeurs

1. **Chrome silencieux, signal fort.** La navigation, les bordures et les cartes restent en gris neutre (`slate`). La couleur est réservée à **un seul accent primaire (`Indigo`)** et aux **vrais états opérationnels** (marge, retard, facture bloquée).
2. **Précision financière.** Tous les montants (`€`), pourcentages (`%`), codes projet (`CP 326018`), compteurs et dates utilisent **`tabular-nums`** (`font-mono` pour les KPIs et cellules chiffrées).
3. **Un seul accent interactif.** `indigo-600` (`dark:indigo-400/500`) est l'unique couleur primaire pour les boutons d'action principaux, onglets actifs, liens actifs et anneaux de focus. `rose-600` est **strictement réservé** au danger, aux retards, aux dépassements, aux conflits CP et à la suppression.
4. **Élévation par luminance & bordures fines (`1px`).** En mode sombre, chaque surface interactive monte en luminance (`#090d16` canvas → `#0e1420` chrome → `#121926` surface → `#182234` subtil → `#1e293b` popover) sans ombres boueuses.
5. **Micro-interactions sobres (Emil Kowalski / Linear).** Durées `120–200ms`, courbe ease-out `cubic-bezier(0.22, 1, 0.36, 1)`, propriétés GPU uniquement (`transform`, `opacity`), feedback tactile discret (`active:scale-[0.98]`), respect absolu de `prefers-reduced-motion: reduce`.

---

## 2. Système de couleurs

| Rôle | Light | Dark | Usage strict |
| :--- | :--- | :--- | :--- |
| **Canvas (L0)** | `#F8FAFC` | `#090D16` | Fond de page |
| **Chrome (L1)** | `#FFFFFF` | `#0E1420` | Sidebar & topbar sticky |
| **Surface (L2)** | `#FFFFFF` | `#121926` | Cartes, bandes KPI, tableaux |
| **Subtle (L3)** | `#F1F5F9` | `#182234` | Champs, en-têtes tableau, hover |
| **Raised (L4)** | `#FFFFFF` | `#1E293B` | Modales, palettes, menus déroulants |
| **Primary Accent** | `#4F46E5` (`indigo-600`) | `#6366F1` (`indigo-500`) | Boutons principaux (max 1 par header), onglets actifs, focus |
| **Success (Sain)** | `#059669` (`emerald`) | `#34D399` | Marge ≥ 30 %, synchro OK, projet sain |
| **Warning (Vigilance)** | `#B45309` (`amber`) | `#FBBF24` | Factures en attente, FNP, vigilance, lecture seule |
| **Danger (Critique)** | `#DC2626` (`rose/red`) | `#F87171` | Retards, dépassements, conflits CP, suppressions uniquement |
| **Neutral / Non chiffré** | `#F1F5F9` / `#475569` | `#1E293B` / `#CBD5E1` | Projets non chiffrés, brouillons, archives |

---

## 3. Typographie & Accessibilité

- **Sans-serif UI :** `Plus Jakarta Sans` (`--font-sans`)
- **Monospace financier & codes :** `JetBrains Mono` (`--font-mono`)
- **Titres :** `h1` en `text-2xl font-bold tracking-tight` ; `h2` de carte en `text-sm font-semibold`.
- **KPIs :** `font-mono text-2xl font-bold tracking-tight tabular-nums`.
- **Contraste minimum WCAG AA :** jamais de `text-slate-400` sur fond blanc pour du texte informatif (utiliser `text-slate-500 dark:text-slate-400`).
- **Clavier :** anneau `:focus-visible` global (`2px solid var(--go-primary)`), `aria-label` obligatoire sur tout bouton icône seul, `Escape` pour fermer toute modale/drawer.

---

## 4. Règles anti-clichés IA

1. Pas de barres d'en-tête arc-en-ciel (1 seul CTA principal Indigo + boutons secondaires neutres).
2. Pas de dégradés violet-bleu sur les cartes, titres ou boutons.
3. Pas de rouge (`rose-600`) sur des actions positives ou des états neutres (« Non chiffré »).
4. Pas de double sélecteur de projet redondant sur desktop lorsque la barre latérale est ouverte.
5. Toujours prévoir un `Annuler` dans les toasts sur les actions rapides (archivage, clôture tâche).
