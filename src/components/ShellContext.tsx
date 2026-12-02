"use client";

import { createContext, useContext } from "react";

export type WorkspaceTab = "overview" | "drive" | "comms";

export interface ShellProject {
  id: string;
  codeProjet: string;
  client: string;
  nomJeu: string;
  category?: string;
  isSandbox: boolean;
  ownerId?: string | null;
  isArchived?: boolean;
  driveInternalRootId?: string | null;
  driveExternalRootId?: string | null;
  budgetSheetId?: string | null;
  retroplanningSheetId?: string | null;
  reportingSheetId?: string | null;
  weeklyTemplateSlidesId?: string | null;
  reportingTemplateSlidesId?: string | null;
  calendarId?: string | null;
  talentsJson?: string;
}

export interface ShellCurrentUser {
  id: string;
  email: string;
  name: string;
  jobTitle: string | null;
  role: string;
  avatarId: string;
  avatarBg: string;
}

export interface ShellStatus {
  projects: ShellProject[];
  activeProjectId: string | null;
  activeProject: ShellProject | null;
  activeProjectAccess?: {
    canView: boolean;
    canEdit: boolean;
    canManageMembers: boolean;
    accessRole: string | null;
  } | null;
  currentUser?: ShellCurrentUser | null;
  oauthConfigured?: boolean;
  authRequired?: boolean;
  googleConnected: boolean;
  googleEmail: string | null;
  geminiConfigured: boolean;
  sandboxMode: boolean;
  cpConflictCount: number;
  extDriftCount: number;
  pendingInvoicesCount?: number;
  lateTasksCount?: number;
}

export interface ShellContextValue {
  status: ShellStatus | null;
  loading: boolean;
  refreshShell: () => Promise<void>;
  selectProject: (projectId: string) => Promise<void>;
  workspaceOpen: boolean;
  setWorkspaceOpen: (open: boolean) => void;
  activeWorkspaceTab: WorkspaceTab;
  setActiveWorkspaceTab: (tab: WorkspaceTab) => void;
}

export const ShellContext = createContext<ShellContextValue>({
  status: null,
  loading: true,
  refreshShell: async () => undefined,
  selectProject: async () => undefined,
  workspaceOpen: false,
  setWorkspaceOpen: () => undefined,
  activeWorkspaceTab: "overview",
  setActiveWorkspaceTab: () => undefined,
});

export function useShell(): ShellContextValue {
  return useContext(ShellContext);
}
