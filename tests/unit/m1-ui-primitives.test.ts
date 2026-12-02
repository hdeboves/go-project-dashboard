import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Input,
  Modal,
  PdfPreviewModal,
  Select,
  SideSheet,
  Skeleton,
  SkeletonCard,
  Tabs,
  Textarea,
  WorkspaceChip,
  cn,
  type BadgeTone,
  type WorkspaceApp,
  type WorkspaceChipTone,
} from "@/components/ui";

const h = React.createElement;

describe("M1 UI Primitives, Tokens & Design Docs Parity", () => {
  it("exports all 16+ primitives and helpers from @/components/ui", () => {
    expect(Button).toBeDefined();
    expect(IconButton).toBeDefined();
    expect(Badge).toBeDefined();
    expect(Card).toBeDefined();
    expect(CardHeader).toBeDefined();
    expect(CardBody).toBeDefined();
    expect(CardFooter).toBeDefined();
    expect(Input).toBeDefined();
    expect(Select).toBeDefined();
    expect(Textarea).toBeDefined();
    expect(ConfirmDialog).toBeDefined();
    expect(EmptyState).toBeDefined();
    expect(Skeleton).toBeDefined();
    expect(SkeletonCard).toBeDefined();
    expect(Tabs).toBeDefined();
    expect(WorkspaceChip).toBeDefined();
    expect(SideSheet).toBeDefined();
    expect(Modal).toBeDefined();
    expect(PdfPreviewModal).toBeDefined();
    expect(cn("a", false, null, undefined, "b")).toBe("a b");
  });

  it("renders Button variants & IconButton accessibility without rose-600 on primary CTAs", () => {
    const primaryHtml = renderToStaticMarkup(
      h(Button, { variant: "primary" }, "Enregistrer")
    );
    expect(primaryHtml).toContain("go-btn-primary");
    expect(primaryHtml).toContain('type="button"');
    expect(primaryHtml).not.toContain("rose-600");

    const loadingHtml = renderToStaticMarkup(
      h(Button, { variant: "tonal", loading: true }, "Chargement")
    );
    expect(loadingHtml).toContain('aria-busy="true"');
    expect(loadingHtml).toContain("disabled");
    expect(loadingHtml).toContain("animate-spin");

    const dangerHtml = renderToStaticMarkup(
      h(Button, { variant: "danger" }, "Supprimer")
    );
    expect(dangerHtml).toContain("var(--go-danger-solid)");
    expect(dangerHtml).not.toContain("rose-500");

    const dangerIconHtml = renderToStaticMarkup(
      h(IconButton, {
        "aria-label": "Supprimer la ligne",
        variant: "danger",
        icon: h("span", null, "X"),
      })
    );
    expect(dangerIconHtml).toContain("var(--go-danger-solid)");
    expect(dangerIconHtml).not.toContain("rose-500");

    const iconBtnHtml = renderToStaticMarkup(
      h(IconButton, {
        "aria-label": "Fermer le panneau",
        size: "lg",
        icon: h("span", null, "X"),
      })
    );
    expect(iconBtnHtml).toContain('aria-label="Fermer le panneau"');
    expect(iconBtnHtml).toContain("h-11 w-11");
  });

  it("renders Badge across all 7 tones with dot and Card variants with semantic tags", () => {
    const tones: BadgeTone[] = [
      "neutral",
      "primary",
      "success",
      "warning",
      "danger",
      "brand-go",
      "brand-intrus",
    ];
    for (const tone of tones) {
      const html = renderToStaticMarkup(
        h(Badge, { tone, dot: true }, `État ${tone}`)
      );
      expect(html).toContain(`État ${tone}`);
      expect(html).toContain("rounded-full");
      expect(html).toContain("go-tabular");
    }

    const sectionCard = renderToStaticMarkup(
      h(
        Card,
        { as: "section", variant: "interactive", padding: "lg" },
        h(CardHeader, { title: "Budget HT", subtitle: "Suivi temps réel" }),
        h(CardBody, null, "Contenu"),
        h(CardFooter, null, "Actions")
      )
    );
    expect(sectionCard.startsWith("<section")).toBe(true);
    expect(sectionCard).toContain("go-card-interactive");
    expect(sectionCard).toContain("Budget HT");
    expect(sectionCard).toContain("Suivi temps réel");
  });

  it("links labels, hints, and error alerts properly on Input, Select, and Textarea", () => {
    const inputHtml = renderToStaticMarkup(
      h(Input, {
        label: "Montant HT",
        hint: "100 % HT uniquement",
        error: "Montant invalide",
        tabular: true,
        required: true,
      })
    );
    const idMatch = /for="([^"]+)"/.exec(inputHtml);
    expect(idMatch?.[1]).toBeTruthy();
    expect(inputHtml).toContain(`id="${idMatch![1]}"`);
    expect(inputHtml).toContain('aria-invalid="true"');
    expect(inputHtml).toContain('role="alert"');
    expect(inputHtml).toContain("tabular-nums");

    const selectFromOptions = renderToStaticMarkup(
      h(Select, {
        label: "Entité",
        options: [
          { value: "GAMERSORIGIN", label: "GamersOrigin" },
          { value: "LINTRUS", label: "L'Intrus" },
        ],
      })
    );
    expect(selectFromOptions).toContain("<option");
    expect(selectFromOptions).toContain("GamersOrigin");
    expect(selectFromOptions).toContain("L&#x27;Intrus");

    const selectFromChildren = renderToStaticMarkup(
      h(
        Select,
        { label: "Statut" },
        h("option", { value: "OK" }, "Validé")
      )
    );
    expect(selectFromChildren).toContain("Validé");

    const textareaHtml = renderToStaticMarkup(
      h(Textarea, {
        label: "Notes",
        error: "Champ requis",
      })
    );
    expect(textareaHtml).toContain('aria-invalid="true"');
    expect(textareaHtml).toContain("Champ requis");
  });

  it("renders Tabs with ARIA roles, tabular badges, and Indigo active indicators", () => {
    const items = [
      { id: "synth", label: "Synthèse", badge: 4 },
      { id: "table", label: "Tableau" },
      { id: "locked", label: "Verrouillé", disabled: true },
    ];
    const segmented = renderToStaticMarkup(
      h(Tabs, {
        items,
        value: "synth",
        onChange: () => undefined,
        variant: "segmented",
        ariaLabel: "Onglets budget",
      })
    );
    expect(segmented).toContain('role="tablist"');
    expect(segmented).toContain('aria-label="Onglets budget"');
    expect(segmented).toContain('role="tab"');
    expect(segmented).toContain('aria-selected="true"');
    expect(segmented).toContain('aria-selected="false"');
    expect(segmented).toContain("tabular-nums");
    expect(segmented).not.toContain("rose-600");

    const underline = renderToStaticMarkup(
      h(Tabs, {
        items,
        value: "table",
        onChange: () => undefined,
        variant: "underline",
      })
    );
    expect(underline).toContain("border-[var(--go-primary)]");
    expect(underline).not.toContain("rose-600");
  });

  it("renders WorkspaceChip across all 6 Workspace apps and all 5 tones including R4 lock marker", () => {
    const apps: WorkspaceApp[] = [
      "drive",
      "gmail",
      "calendar",
      "docs",
      "sheets",
      "slides",
    ];
    const tones: WorkspaceChipTone[] = [
      "neutral",
      "success",
      "warning",
      "danger",
      "locked",
    ];

    for (const app of apps) {
      for (const tone of tones) {
        const html = renderToStaticMarkup(
          h(WorkspaceChip, {
            app,
            tone,
            label: `Ressource ${app}`,
            status: tone === "locked" ? "VERROU 02.1" : "Prêt",
            href: "https://drive.google.com/drive/folders/abc",
            onPreview: () => undefined,
            onAction: () => undefined,
            actionLabel: "Sync",
          })
        );
        expect(html).toContain(`data-workspace-app="${app}"`);
        expect(html).toContain(`data-workspace-tone="${tone}"`);
        expect(html).toContain(`Ressource ${app}`);
        expect(html).toContain('target="_blank"');
        expect(html).toContain('rel="noreferrer"');
        expect(html).toContain("Sync");
        if (tone === "locked") {
          expect(html).toContain("VERROU 02.1");
          expect(html).toContain("lucide-lock");
        }
      }
    }

    const linkOnlyChip = renderToStaticMarkup(
      h(WorkspaceChip, {
        app: "docs",
        label: "CR Krisp 02.3",
        href: "https://docs.google.com/document/d/123/edit",
      })
    );
    expect(linkOnlyChip.startsWith("<a ")).toBe(true);
    expect(linkOnlyChip).toContain('target="_blank"');
  });

  it("renders hardened SideSheet, Modal, ConfirmDialog, EmptyState, Skeleton & PdfPreviewModal", () => {
    const sheetHtml = renderToStaticMarkup(
      h(SideSheet, {
        open: true,
        onClose: () => undefined,
        title: "Google Workspace",
        subtitle: "Projet 326018",
        children: h("p", null, "Contenu Workspace"),
      })
    );
    expect(sheetHtml).toContain('role="dialog"');
    expect(sheetHtml).toContain('aria-modal="true"');
    expect(sheetHtml).toContain("z-[60]");
    expect(sheetHtml).toContain("bottom-0");
    expect(sheetHtml).toContain("md:right-0");
    expect(sheetHtml).toContain("Contenu Workspace");

    expect(
      renderToStaticMarkup(
        h(Modal, {
          open: false,
          onClose: () => undefined,
          children: "Hidden",
        })
      )
    ).toBe("");

    const modalHtml = renderToStaticMarkup(
      h(Modal, {
        open: true,
        onClose: () => undefined,
        ariaLabel: "Test modal",
        children: h("p", null, "Contenu modale"),
      })
    );
    expect(modalHtml).toContain('role="dialog"');
    expect(modalHtml).toContain('aria-modal="true"');
    expect(modalHtml).toContain("z-[60]");
    expect(modalHtml).toContain("var(--go-surface-elevated)");
    expect(modalHtml).not.toContain("bg-[#111827]");

    const confirmHtml = renderToStaticMarkup(
      h(ConfirmDialog, {
        open: true,
        onClose: () => undefined,
        onConfirm: () => undefined,
        title: "Supprimer la facture ?",
        description: "Action irréversible",
        confirmLabel: "Supprimer",
        tone: "danger",
      })
    );
    expect(confirmHtml).toContain("Supprimer la facture ?");
    expect(confirmHtml).toContain("Annuler");
    expect(confirmHtml).toContain("Supprimer");

    const emptyHtml = renderToStaticMarkup(
      h(EmptyState, {
        title: "Aucune facture",
        description: "Déposez un PDF pour démarrer",
        action: h(Button, { variant: "primary" }, "Importer"),
      })
    );
    expect(emptyHtml).toContain("Aucune facture");
    expect(emptyHtml).toContain("Importer");

    const pdfHtml = renderToStaticMarkup(
      h(PdfPreviewModal, {
        open: true,
        title: "Facture 01.pdf",
        subtitle: "Prestataire Test",
        previewUrl: "/api/projects/p1/invoices/i1/preview",
        driveUrl: "https://drive.google.com/file/d/abc/view",
        onClose: () => undefined,
      })
    );
    expect(pdfHtml).toContain("<iframe");
    expect(pdfHtml).toContain("go-skeleton");
    expect(pdfHtml).toContain("Télécharger");
    expect(pdfHtml).toContain("download=");
    expect(pdfHtml).toContain("Drive");
    expect(pdfHtml).not.toContain("bg-[#111827]");
  });

  it("keeps globals.css tokens and docs (DESIGN.md, DESIGN_SYSTEM.md, SPEC.md, TASKS.md) synchronized", () => {
    const root = process.cwd();
    const css = fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8");
    const designMd = fs.readFileSync(path.join(root, "DESIGN.md"), "utf8");
    const designSystemMd = fs.readFileSync(
      path.join(root, "docs/DESIGN_SYSTEM.md"),
      "utf8"
    );
    const specMd = fs.readFileSync(path.join(root, "docs/SPEC.md"), "utf8");
    const archMd = fs.readFileSync(
      path.join(root, "docs/ARCHITECTURE.md"),
      "utf8"
    );
    const tasksMd = fs.readFileSync(path.join(root, "docs/TASKS.md"), "utf8");

    expect(css).toContain("--go-success: #047857");
    expect(css).toContain("--go-warning: #B45309");
    expect(css).toContain("--go-danger: #DC2626");
    expect(css).toContain("--go-primary-solid: #4F46E5");
    expect(css).toContain("--color-primary-container: var(--go-primary-container)");
    expect(css).toContain(".go-tabular");
    expect(css).toContain(".no-scrollbar");
    expect(css).not.toContain("#0c0d11;\n  border-right");

    expect(designMd).toContain("#047857");
    expect(designMd).toContain("Soldé 100 %");
    expect(designSystemMd).toContain("WorkspaceChip.tsx");
    expect(designSystemMd).toContain("SideSheet.tsx");

    expect(specMd).toContain("/retroplanning?mine=1");
    expect(specMd).toContain("BudgetLineSelector");
    expect(specMd).toContain("ProjectFicheCard");
    expect(specMd).not.toContain("| `/my-tasks`");
    expect(archMd).toContain("22 modèles");
    expect(tasksMd).toContain("/retroplanning?mine=1");
  });

  it("enforces WCAG 2.1 AA >= 4.5:1 on primary and danger button/container tokens in globals.css", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "src/app/globals.css"),
      "utf8"
    );

    const relativeLuminance = (hex: string): number => {
      const clean = hex.replace("#", "");
      const [r, g, b] = [0, 2, 4].map((offset) => {
        const c = parseInt(clean.slice(offset, offset + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    const contrastRatio = (hexA: string, hexB: string): number => {
      const l1 = relativeLuminance(hexA);
      const l2 = relativeLuminance(hexB);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const extractRule = (selector: string): string => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`).exec(css);
      expect(match?.[1], `Missing CSS rule ${selector}`).toBeTruthy();
      return match![1];
    };

    const primarySelectors = [
      ".go-btn-primary",
      ".go-btn-primary:hover:not(:disabled)",
      ".dark .go-btn-primary",
      ".dark .go-btn-primary:hover:not(:disabled)",
    ];

    for (const selector of primarySelectors) {
      const body = extractRule(selector);
      expect(body.toLowerCase()).not.toContain("#6366f1");
      expect(body.toLowerCase()).not.toContain("#7174f7");
      expect(body.toLowerCase()).not.toContain("#6760f8");
      const gradientMatch = /linear-gradient\([^)]*\)/.exec(body);
      expect(gradientMatch?.[0], `Missing gradient in ${selector}`).toBeTruthy();
      const hexStops = gradientMatch![0].match(/#[0-9a-fA-F]{6}/g) ?? [];
      expect(hexStops.length).toBeGreaterThanOrEqual(2);
      for (const stop of hexStops) {
        expect(contrastRatio("#FFFFFF", stop)).toBeGreaterThanOrEqual(4.5);
      }
    }

    const rootRule = extractRule(":root");
    const darkRule = extractRule(".dark");
    const themeRule = extractRule("@theme inline");

    const getToken = (block: string, token: string): string => {
      const match = new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`).exec(block);
      expect(match?.[1], `Missing ${token}`).toBeTruthy();
      return match![1];
    };

    const lightDangerSolid = getToken(rootRule, "--go-danger-solid");
    const darkDangerSolid = getToken(darkRule, "--go-danger-solid");
    expect(contrastRatio("#FFFFFF", lightDangerSolid)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", darkDangerSolid)).toBeGreaterThanOrEqual(4.5);

    const lightDangerContainer = getToken(rootRule, "--go-danger-container");
    const lightDangerOnContainer = getToken(rootRule, "--go-danger-on-container");
    expect(
      contrastRatio(lightDangerOnContainer, lightDangerContainer)
    ).toBeGreaterThanOrEqual(4.5);

    const darkDangerContainer = getToken(darkRule, "--go-danger-container");
    const darkDangerOnContainer = getToken(darkRule, "--go-danger-on-container");
    expect(
      contrastRatio(darkDangerOnContainer, darkDangerContainer)
    ).toBeGreaterThanOrEqual(4.5);

    expect(themeRule).toContain("--color-danger-solid: var(--go-danger-solid)");
    expect(themeRule).toContain(
      "--color-danger-on-container: var(--go-danger-on-container)"
    );
  });
});
