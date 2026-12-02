import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/",
}));

import { AppShell } from "@/components/AppShell";
import { CommandPalette } from "@/components/CommandPalette";
import { NotificationBell } from "@/components/NotificationBell";
import { ProjectShareModal } from "@/components/ProjectShareModal";
import { ProjectSwitcherCombobox } from "@/components/ProjectSwitcherCombobox";
import {
  ShellContext,
  type ShellContextValue,
  type ShellProject,
} from "@/components/ShellContext";
import { ToastContainer } from "@/components/ToastContainer";
import {
  WorkspaceQuickBar,
  WorkspaceSidePanel,
  WorkspaceSmartChip,
} from "@/components/workspace";

const h = React.createElement;

const SAMPLE_PROJECT: ShellProject = {
  id: "proj-1",
  codeProjet: "326018",
  client: "Riot Games",
  nomJeu: "Valorant Masters",
  category: "EVENT",
  isSandbox: true,
  driveInternalRootId: "drive-int-root",
  driveExternalRootId: "drive-ext-root",
  budgetSheetId: "sheet-budget-1",
  retroplanningSheetId: "sheet-retro-1",
  weeklyTemplateSlidesId: "slides-weekly-1",
  calendarId: "cal-secondary-1@group.calendar.google.com",
};

function makeShellValue(
  overrides: Partial<ShellContextValue> = {}
): ShellContextValue {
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
      currentUser: {
        id: "user-1",
        email: "alex@gamersorigin.com",
        name: "Alex",
        jobTitle: "Producer",
        role: "ADMIN",
        avatarId: "gamer-cat",
        avatarBg: "#4F46E5",
      },
      oauthConfigured: true,
      authRequired: true,
      googleConnected: true,
      googleEmail: "alex@gamersorigin.com",
      geminiConfigured: true,
      sandboxMode: true,
      cpConflictCount: 0,
      extDriftCount: 1,
      pendingInvoicesCount: 2,
      lateTasksCount: 0,
    },
    loading: false,
    refreshShell: async () => undefined,
    selectProject: async () => undefined,
    workspaceOpen: false,
    setWorkspaceOpen: () => undefined,
    activeWorkspaceTab: "overview",
    setActiveWorkspaceTab: () => undefined,
    ...overrides,
  };
}

describe("M2 Shell & Contextual Google Workspace Components", () => {
  it("renders WorkspaceSmartChip with metadata details button and R4 lock marker", () => {
    const html = renderToStaticMarkup(
      h(WorkspaceSmartChip, {
        app: "sheets",
        label: "Rétroplanning 02.1",
        status: "VERROU 02.1",
        tone: "locked",
        href: "https://docs.google.com/spreadsheets/d/sheet-retro-1/edit",
        meta: {
          title: "Rétroplanning interne 02.1",
          description: "Jamais synchronisé vers [EXT].",
          policyNote: "VERROU 02.1 · Jamais synchro [EXT]",
        },
      })
    );
    expect(html).toContain("Rétroplanning 02.1");
    expect(html).toContain("VERROU 02.1");
    expect(html).toContain('aria-label="Détails Rétroplanning 02.1"');
    expect(html).not.toContain("bg-rose-600");
  });

  it("renders WorkspaceQuickBar and WorkspaceSidePanel when workspaceOpen is true", () => {
    const shellVal = makeShellValue({ workspaceOpen: true });
    const html = renderToStaticMarkup(
      h(
        ShellContext.Provider,
        { value: shellVal },
        h("div", null, h(WorkspaceQuickBar), h(WorkspaceSidePanel))
      )
    );
    expect(html).toContain('data-testid="workspace-quickbar-btn"');
    expect(html).toContain("Google Workspace");
    expect(html).toContain("VERROU 02.1 · Jamais synchro [EXT]");
    expect(html).toContain("PROD IMMUABLE");
    expect(html).toContain("Gmail Draft-First");
    expect(html).toContain("Agenda secondaire");
    expect(html).toContain("Dossier Drive [INT]");
  });

  it("renders CommandPalette inside Modal with filter tabs before Budget navigation button", () => {
    const shellVal = makeShellValue();
    const html = renderToStaticMarkup(
      h(
        ShellContext.Provider,
        { value: shellVal },
        h(CommandPalette, {
          open: true,
          onClose: () => undefined,
          projects: [SAMPLE_PROJECT],
          activeProjectId: SAMPLE_PROJECT.id,
          onSelectProject: async () => undefined,
          theme: "light",
          onToggleTheme: () => undefined,
        })
      )
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Recherche rapide"');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain("Google Workspace");
    expect(html).toContain("Budget");
    expect(html).not.toContain("bg-[#111827]");
  });

  it("renders NotificationBell, ProjectSwitcherCombobox, ToastContainer, and ProjectShareModal without legacy tokens", () => {
    const bellHtml = renderToStaticMarkup(
      h(NotificationBell, { enabled: false })
    );
    expect(bellHtml).toContain('data-testid="notification-bell-btn"');

    const switcherHtml = renderToStaticMarkup(
      h(ProjectSwitcherCombobox, {
        projects: [SAMPLE_PROJECT],
        activeProjectId: SAMPLE_PROJECT.id,
        onSelect: async () => undefined,
      })
    );
    expect(switcherHtml).toContain('data-testid="active-project-switcher"');
    expect(switcherHtml).not.toContain("bg-[#171920]");

    const toastHtml = renderToStaticMarkup(h(ToastContainer));
    expect(toastHtml).toBe("");

    const shareHtml = renderToStaticMarkup(
      h(ProjectShareModal, {
        projectId: SAMPLE_PROJECT.id,
        projectLabel: "Riot Games — Valorant Masters (326018)",
        open: true,
        onClose: () => undefined,
      })
    );
    expect(shareHtml).toContain("Partager le projet");
    expect(shareHtml).toContain("min-h-11");
    expect(shareHtml).not.toContain("bg-indigo-600");
  });

  it("renders AppShell loading skeleton while statusLoading so unauthenticated routes do not fire 401 child fetches", () => {
    const html = renderToStaticMarkup(
      h(AppShell, null, h("div", null, "Protected Content"))
    );
    expect(html).toContain("go-skeleton");
    expect(html).not.toContain("Protected Content");
    expect(html).not.toContain("notification-bell-btn");
  });

  it("enforces static design-system hygiene across all M2 shell & workspace files", () => {
    const root = process.cwd();
    const ownedFiles = [
      "src/components/ShellContext.tsx",
      "src/components/AppShell.tsx",
      "src/components/CommandPalette.tsx",
      "src/components/NotificationBell.tsx",
      "src/components/ProjectSwitcherCombobox.tsx",
      "src/components/ToastContainer.tsx",
      "src/components/ProjectShareModal.tsx",
      "src/components/workspace/WorkspaceSidePanel.tsx",
      "src/components/workspace/WorkspaceSmartChip.tsx",
      "src/components/workspace/WorkspaceQuickBar.tsx",
      "src/components/workspace/index.ts",
    ];

    for (const rel of ownedFiles) {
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
    }
  });
});
