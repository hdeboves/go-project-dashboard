import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { toCents } from "@/lib/budget/calculator";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/settings",
  useSearchParams: () => new URLSearchParams(),
}));

import ProjectsPage from "@/app/projects/page";
import ProfilePage from "@/app/profile/page";
import SettingsPage from "@/app/settings/page";
import TeamAndAdminPage from "@/app/team/page";
import {
  ShellContext,
  type ShellContextValue,
  type ShellProject,
} from "@/components/ShellContext";

const h = React.createElement;

const SAMPLE_PROJECT: ShellProject = {
  id: "proj-1",
  codeProjet: "326018",
  client: "Cristaline",
  nomJeu: "Gaming",
  category: "JEU",
  isSandbox: true,
  driveInternalRootId: "drive-int-root",
  driveExternalRootId: "drive-ext-root",
};

function makeShellValue(role: "ADMIN" | "MEMBER" | null = "ADMIN"): ShellContextValue {
  return {
    status: {
      projects: [SAMPLE_PROJECT],
      activeProjectId: SAMPLE_PROJECT.id,
      activeProject: SAMPLE_PROJECT,
      activeProjectAccess: {
        canView: true,
        canEdit: true,
        canManageMembers: true,
        accessRole: "OWNER",
      },
      currentUser: role
        ? {
            id: "user-1",
            email: "alex@gamersorigin.com",
            name: "Alex",
            jobTitle: "Producer",
            role,
            avatarId: "gamer-cat",
            avatarBg: "#4F46E5",
          }
        : null,
      oauthConfigured: true,
      authRequired: true,
      googleConnected: true,
      googleEmail: "alex@gamersorigin.com",
      geminiConfigured: true,
      sandboxMode: true,
      cpConflictCount: 0,
      extDriftCount: 0,
      pendingInvoicesCount: 0,
      lateTasksCount: 0,
    },
    loading: false,
    refreshShell: async () => undefined,
    selectProject: async () => undefined,
    workspaceOpen: false,
    setWorkspaceOpen: () => undefined,
    activeWorkspaceTab: "overview",
    setActiveWorkspaceTab: () => undefined,
  };
}

describe("M2 Portfolio & Admin Pages", () => {
  it("renders SettingsPage with required testids, Draft-First diagnostics, and PROD lock banner", () => {
    const html = renderToStaticMarkup(
      h(
        ShellContext.Provider,
        { value: makeShellValue("ADMIN") },
        h(SettingsPage)
      )
    );
    expect(html).toContain("Paramètres");
    expect(html).toContain('data-testid="prod-lock-banner"');
    expect(html).toContain("protégés");
    expect(html).toContain('data-testid="save-settings-btn"');
  });

  it("renders ProjectsPage, TeamAndAdminPage, and ProfilePage cleanly under ShellContext", () => {
    const shellVal = makeShellValue("ADMIN");
    const projectsHtml = renderToStaticMarkup(
      h(ShellContext.Provider, { value: shellVal }, h(ProjectsPage))
    );
    expect(projectsHtml).toContain("Tous les projets");
    expect(projectsHtml).toContain('data-testid="portfolio-summary-strip"');
    expect(projectsHtml).toContain('data-testid="projects-tab-active"');

    const teamHtml = renderToStaticMarkup(
      h(ShellContext.Provider, { value: shellVal }, h(TeamAndAdminPage))
    );
    expect(teamHtml).toContain("Équipe &amp; Administration");
    expect(teamHtml).toContain("Journal d&#x27;audit");

    const profileHtml = renderToStaticMarkup(
      h(ShellContext.Provider, { value: shellVal }, h(ProfilePage))
    );
    expect(profileHtml).toContain("Mon profil &amp; Avatar");
  });

  it("enforces static design-system hygiene and architectural rules across all 4 M2 pages", () => {
    const root = process.cwd();
    const pages = [
      "src/app/projects/page.tsx",
      "src/app/team/page.tsx",
      "src/app/profile/page.tsx",
      "src/app/settings/page.tsx",
    ];

    for (const rel of pages) {
      const content = fs.readFileSync(path.join(root, rel), "utf8");
      expect(content, `${rel} contains sub-11px text`).not.toMatch(
        /text-\[(?:9|9\.5|10)px\]/
      );
      expect(content, `${rel} contains legacy dark hex`).not.toMatch(
        /#111827|#171920|#14161C/i
      );
      expect(content, `${rel} contains bg-rose-600`).not.toContain(
        "bg-rose-600"
      );
      expect(content, `${rel} contains slate-400/500 contrast violations`).not.toMatch(
        /text-slate-(?:400|500)/
      );
    }

    const projectsSrc = fs.readFileSync(
      path.join(root, "src/app/projects/page.tsx"),
      "utf8"
    );
    expect(projectsSrc).not.toContain("/api/shell/status");
    expect(projectsSrc).toContain("Soldé 100 %");

    const settingsSrc = fs.readFileSync(
      path.join(root, "src/app/settings/page.tsx"),
      "utf8"
    );
    expect(settingsSrc).toContain("useShell");
    expect(settingsSrc).toContain("ConfirmDialog");
    expect(settingsSrc).toMatch(/shellLoading\s*\|\|\s*!isAdmin/);

    const profileSrc = fs.readFileSync(
      path.join(root, "src/app/profile/page.tsx"),
      "utf8"
    );
    expect(profileSrc).not.toContain("TemplatesQuickLinksCard");
  });

  it("evaluates getBudgetConsumptionState in src/app/projects/page.tsx accurately at 899.90, 900.00, 999.90, 1000.00, and 1000.10", () => {
    const filePath = path.join(process.cwd(), "src/app/projects/page.tsx");
    const sourceText = fs.readFileSync(filePath, "utf8");
    const sourceFile = ts.createSourceFile(
      filePath,
      sourceText,
      ts.ScriptTarget.Latest,
      true
    );

    let fnText = "";
    ts.forEachChild(sourceFile, (node) => {
      if (
        ts.isFunctionDeclaration(node) &&
        node.name?.text === "getBudgetConsumptionState"
      ) {
        fnText = sourceText.slice(node.getStart(sourceFile), node.getEnd());
      }
    });
    expect(fnText).toContain("toCents");

    const jsCode = ts.transpileModule(fnText, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;

    const getBudgetConsumptionState = new Function(
      "toCents",
      `${jsCode}; return getBudgetConsumptionState;`
    )(toCents) as (
      totalActualHt: number,
      totalPreOpHt: number,
      consumedPct: number
    ) => {
      tone: string;
      textClass: string;
      label: string;
      isSettled: boolean;
    };

    expect(getBudgetConsumptionState(899.9, 1000.0, 90)).toMatchObject({
      tone: "neutral",
      label: "89%",
      isSettled: false,
    });
    expect(getBudgetConsumptionState(900.0, 1000.0, 90)).toMatchObject({
      tone: "warning",
      label: "Vigilance 90%",
      isSettled: false,
    });
    expect(getBudgetConsumptionState(999.9, 1000.0, 100)).toMatchObject({
      tone: "warning",
      label: "Vigilance 99%",
      isSettled: false,
    });
    expect(getBudgetConsumptionState(1000.0, 1000.0, 100)).toMatchObject({
      tone: "success",
      label: "Soldé 100 %",
      isSettled: true,
    });
    expect(getBudgetConsumptionState(1000.1, 1000.0, 100)).toMatchObject({
      tone: "danger",
      label: "Dépassement (101%)",
      isSettled: false,
    });
  });
});
