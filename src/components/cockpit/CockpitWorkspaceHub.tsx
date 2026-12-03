"use client";

import { PanelRightOpen, ShieldCheck } from "lucide-react";
import { useShell } from "@/components/ShellContext";
import { Badge, Button, Card } from "@/components/ui";
import { WorkspaceSmartChip } from "@/components/workspace/WorkspaceSmartChip";

export interface CockpitWorkspaceHubProps {
  projectCode: string;
  driveInternalRootId: string | null;
  driveExternalRootId: string | null;
  budgetSheetId: string | null;
  retroplanningSheetId: string | null;
  weeklyTemplateSlidesId: string | null;
  calendarId: string | null;
  pendingInvoices: number;
  extDrift: number;
  meetingsCount: number;
}

export function CockpitWorkspaceHub({
  projectCode,
  driveInternalRootId,
  driveExternalRootId,
  budgetSheetId,
  retroplanningSheetId,
  weeklyTemplateSlidesId,
  calendarId,
  pendingInvoices,
  extDrift,
  meetingsCount,
}: CockpitWorkspaceHubProps) {
  const { setWorkspaceOpen, setActiveWorkspaceTab } = useShell();

  const driveIntUrl = driveInternalRootId
    ? `https://drive.google.com/drive/folders/${driveInternalRootId}`
    : undefined;
  const budgetSheetUrl = budgetSheetId
    ? `https://docs.google.com/spreadsheets/d/${budgetSheetId}/edit`
    : undefined;
  const retroSheetUrl = retroplanningSheetId
    ? `https://docs.google.com/spreadsheets/d/${retroplanningSheetId}/edit`
    : undefined;
  const weeklySlidesUrl = weeklyTemplateSlidesId
    ? `https://docs.google.com/presentation/d/${weeklyTemplateSlidesId}/edit`
    : undefined;
  const calendarUrl = calendarId
    ? `https://calendar.google.com/calendar/u/0/r?cid=${encodeURIComponent(calendarId)}`
    : undefined;

  return (
    <Card
      variant="default"
      padding="md"
      data-testid="cockpit-workspace-hub"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold tracking-tight text-[var(--go-text)]">
            Suite Google Workspace connectée
          </h2>
          <Badge
            tone="success"
            icon={<ShieldCheck className="h-3 w-3" aria-hidden="true" />}
          >
            CP {projectCode} · PROD immuable
          </Badge>
          {driveExternalRootId && (
            <Badge tone={extDrift > 0 ? "warning" : "neutral"}>
              {extDrift > 0
                ? `${extDrift} fichier(s) à publier [EXT]`
                : "Espace [EXT] à jour"}
            </Badge>
          )}
        </div>

        <Button
          variant="tonal"
          size="sm"
          onClick={() => {
            setActiveWorkspaceTab("overview");
            setWorkspaceOpen(true);
          }}
          icon={<PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          Panneau Workspace
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <WorkspaceSmartChip
          app="drive"
          label="Drive 01..06 [INT]"
          status={driveIntUrl ? "Lié" : "Local"}
          tone={driveIntUrl ? "success" : "neutral"}
          href={driveIntUrl}
          onPreview={() => {
            setActiveWorkspaceTab("drive");
            setWorkspaceOpen(true);
          }}
          previewLabel="Fichiers"
          meta={{
            title: "Arborescence interne [INT]",
            description:
              "Accès direct aux dossiers 01..06 avec garde-fou PROD et barrière [EXT].",
            policyNote: "PROD IMMUABLE",
          }}
        />

        <WorkspaceSmartChip
          app="sheets"
          label="Budget 01.1"
          status={pendingInvoices > 0 ? `${pendingInvoices} fact.` : "100 % HT"}
          tone={pendingInvoices > 0 ? "warning" : "success"}
          href={budgetSheetUrl}
          meta={{
            title: "Google Sheets Budget (01.1)",
            description:
              "Suivi Pre-Op / Engagé / Post-Op 100 % HT avec seuils 90 % et > 100 %.",
            policyNote: "Factures 100 % HT (zéro TVA)",
          }}
        />

        <WorkspaceSmartChip
          app="sheets"
          label="Rétroplanning 02.1"
          status="VERROU 02.1"
          tone="locked"
          href={retroSheetUrl}
          meta={{
            title: "Rétroplanning Actif (02.1)",
            description:
              "Document de pilotage strictement interne : jamais synchronisé en continu vers l'espace client.",
            policyNote: "VERROU 02.1 · Jamais synchro [EXT]",
          }}
        />

        <WorkspaceSmartChip
          app="docs"
          label="Docs CR 02.3"
          status={meetingsCount > 0 ? `${meetingsCount} CR` : "Krisp"}
          tone={meetingsCount > 0 ? "success" : "neutral"}
          onPreview={() => {
            setActiveWorkspaceTab("drive");
            setWorkspaceOpen(true);
          }}
          previewLabel="Voir Docs"
          meta={{
            title: "Comptes rendus Google Docs (02.3)",
            description:
              "Classement automatique des notes Krisp en Google Docs et conversion vers tâches.",
          }}
        />

        <WorkspaceSmartChip
          app="slides"
          label="Weekly Slides 03.2"
          status={weeklySlidesUrl ? "Prêt" : "Modèle"}
          tone={weeklySlidesUrl ? "success" : "neutral"}
          href={weeklySlidesUrl}
          meta={{
            title: "Présentation Weekly Client (03.2)",
            description:
              "Génération automatique des slides hebdomadaires et préparation du brouillon Gmail.",
          }}
        />

        <WorkspaceSmartChip
          app="gmail"
          label="Gmail #drafts"
          status="Draft-First"
          tone="neutral"
          href="https://mail.google.com/mail/u/0/#drafts"
          onPreview={() => {
            setActiveWorkspaceTab("comms");
            setWorkspaceOpen(true);
          }}
          previewLabel="Brouillons"
          meta={{
            title: "Assistant Gmail Draft-First",
            description:
              "Création de brouillons comptabilité Pennylane & Weeklys uniquement — aucun envoi automatique.",
            policyNote: "Gmail Draft-First strict",
          }}
        />

        <WorkspaceSmartChip
          app="calendar"
          label="Agenda projet"
          status={calendarId ? "Secondaire" : "À lier"}
          tone={calendarId ? "success" : "neutral"}
          href={calendarUrl}
          onPreview={() => {
            setActiveWorkspaceTab("comms");
            setWorkspaceOpen(true);
          }}
          previewLabel="Événements"
          meta={{
            title: "Agenda Google secondaire dédié",
            description:
              "Synchronisation des jalons J-X sur l'agenda dédié du projet (agenda personnel primary interdit).",
            policyNote: "Agenda secondaire uniquement",
          }}
        />
      </div>
    </Card>
  );
}
