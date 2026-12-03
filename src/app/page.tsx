import { cookies } from "next/headers";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  FolderGit2,
  FolderKanban,
  FolderOpen,
  GanttChartSquare,
  ListChecks,
  Receipt,
  Settings,
  Sparkles,
  Wallet,
} from "lucide-react";
import { ACTIVE_PROJECT_COOKIE } from "@/lib/auth/cookies";
import {
  CockpitInvoiceDropzone,
  type CockpitBudgetLineOption,
  type CockpitInvoiceItem,
  type CockpitQuoteOption,
} from "@/components/cockpit/CockpitInvoiceDropzone";
import { CockpitQuoteDropzone } from "@/components/cockpit/CockpitQuoteDropzone";
import {
  CockpitTaskCreator,
  type CockpitTeamUserOption,
} from "@/components/cockpit/CockpitTaskModal";
import {
  ProjectFicheCard,
  type SuggestedDeliverableOption,
} from "@/components/cockpit/ProjectFicheCard";
import { ProjectHeroBanner } from "@/components/cockpit/ProjectHeroBanner";
import { UpcomingTasksCard } from "@/components/cockpit/UpcomingTasksCard";
import {
  buildVisibleInvoicesWhere,
  buildVisibleProjectsWhere,
  getCurrentUser,
} from "@/lib/auth/session";
import { toCents } from "@/lib/budget/calculator";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { parseProjectFiche } from "@/lib/projects/fiche";
import { formatAuditActionFr } from "@/lib/shared/audit-labels";
import { getParisTodayIso, startOfParisTodayUtc } from "@/lib/shared/dates";
import {
  PROJECT_CATEGORY_META,
  normalizeProjectCategory,
} from "@/lib/templates/project-templates";

export const dynamic = "force-dynamic";

function formatEurCompact(val: number): string {
  const rounded = Math.round(Number.isFinite(val) ? val : 0);
  const formatted = rounded
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  return `${formatted}\u00A0€`;
}

function formatShortDate(date: Date | null): string {
  if (!date) return "Sans date";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(date);
}

function formatIsoFrenchDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "À définir";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}

function parseIsoUtcMs(iso: string | null | undefined): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function computeTimelineState(params: {
  startIso: string;
  endIso: string;
  todayIso: string;
  allTasksDone: boolean;
}) {
  const endMs = parseIsoUtcMs(params.endIso);
  const todayMs = parseIsoUtcMs(params.todayIso);
  const startMs = parseIsoUtcMs(params.startIso);

  if (endMs === null || todayMs === null) {
    return {
      endDateLabel: "À définir",
      countdownLabel: "À planifier",
      countdownTone: "slate" as const,
      timeProgressPct: 0,
      hasDates: false,
    };
  }

  const diffDays = Math.round((endMs - todayMs) / 86_400_000);
  const endDateLabel = formatIsoFrenchDate(params.endIso);

  let countdownLabel = "";
  let countdownTone: "indigo" | "amber" | "rose" | "emerald" | "slate" =
    "indigo";

  if (params.allTasksDone && diffDays <= 0) {
    countdownLabel = "Clôturé";
    countdownTone = "emerald";
  } else if (diffDays < 0) {
    countdownLabel = `Dépassée de ${Math.abs(diffDays)} j`;
    countdownTone = "rose";
  } else if (diffDays === 0) {
    countdownLabel = "Aujourd'hui";
    countdownTone = "amber";
  } else if (diffDays <= 7) {
    countdownLabel = `J-${diffDays}`;
    countdownTone = "amber";
  } else {
    countdownLabel = `J-${diffDays}`;
    countdownTone = "indigo";
  }

  let timeProgressPct = 0;
  if (startMs !== null && endMs > startMs) {
    const raw = ((todayMs - startMs) / (endMs - startMs)) * 100;
    timeProgressPct = Math.max(0, Math.min(100, Math.round(raw)));
  } else if (diffDays <= 0) {
    timeProgressPct = 100;
  }

  return {
    endDateLabel,
    countdownLabel,
    countdownTone,
    timeProgressPct,
    hasDates: true,
  };
}

export default async function CommandCenterPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  const sp = await searchParams;
  const [cookieStore, currentUser] = await Promise.all([
    cookies(),
    getCurrentUser(prisma),
  ]);
  const cookieProjectId = cookieStore.get(ACTIVE_PROJECT_COOKIE)?.value ?? null;

  const projects = await prisma.project.findMany({
    where: {
      ...buildVisibleProjectsWhere(currentUser),
      isArchived: false,
    },
    orderBy: [{ isSandbox: "desc" }, { createdAt: "asc" }],
  });

  const targetId =
    sp.projectId || cookieProjectId || currentUser?.lastActiveProjectId;
  const activeProject =
    projects.find((p) => p.id === targetId) ?? projects[0] ?? null;

  const [googleConn, geminiRow, recentLogs] = await Promise.all([
    prisma.googleConnection.findFirst({ orderBy: { updatedAt: "desc" } }),
    prisma.appSetting.findUnique({ where: { key: "GEMINI_API_KEY" } }),
    prisma.auditLog.findMany({
      where: activeProject ? { projectId: activeProject.id } : undefined,
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  let hasDbGemini = false;
  if (geminiRow?.valueEnc) {
    try {
      hasDbGemini = decryptSecret(geminiRow.valueEnc).trim().length > 0;
    } catch {
      hasDbGemini = false;
    }
  }
  const geminiConfigured =
    hasDbGemini || Boolean(process.env.GEMINI_API_KEY?.trim());
  const setupComplete =
    Boolean(googleConn) && geminiConfigured && Boolean(activeProject);

  let budgetSoldHt = 0;
  let budgetPreOpHt = 0;
  let budgetPostOpHt = 0;
  let pendingInvoices = 0;
  let extDrift = 0;
  let retroProposals = 0;
  let totalTasks = 0;
  let doneTasks = 0;
  let lateTasksCount = 0;
  let upcomingTasks: Array<{
    id: string;
    tache: string;
    phase: string;
    owner: string | null;
    endDate: Date | null;
    status: string;
  }> = [];
  let cockpitBudgetLines: CockpitBudgetLineOption[] = [];
  let cockpitQuotes: CockpitQuoteOption[] = [];
  let cockpitPendingInvoices: CockpitInvoiceItem[] = [];
  let cockpitTaskPhases: string[] = [];
  let cockpitTeamUsers: CockpitTeamUserOption[] = [];
  let derivedStartDate = "";
  let derivedEndDate = "";
  let suggestedDeliverables: SuggestedDeliverableOption[] = [];
  let canEditFiche = true;

  if (activeProject) {
    const [
      budgetLines,
      pendingInvoiceRows,
      quoteRows,
      drift,
      proposals,
      tasksCount,
      tasksDoneCount,
      tasksLateCount,
      nextTasks,
      phaseRows,
      teamUserRows,
      dateBounds,
      milestoneRows,
      extDriveNodes,
      membershipRow,
    ] = await Promise.all([
      prisma.budgetLine.findMany({
        where: { projectId: activeProject.id },
        orderBy: [{ sheetRowIndex: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          category: true,
          objet: true,
          saleTotalHt: true,
          preOpTotalHt: true,
          postOpTotalHt: true,
        },
      }),
      prisma.invoice.findMany({
        where: buildVisibleInvoicesWhere(activeProject.id, currentUser, {
          onlyPending: true,
        }),
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          originalFilename: true,
          renamedFilename: true,
          vendorName: true,
          invoiceNumber: true,
          invoiceDate: true,
          amountHt: true,
          tvaAmount: true,
          amountTtc: true,
          prestationLabel: true,
          budgetLineId: true,
          quoteId: true,
          detectedCodeProjet: true,
          projectCodesJson: true,
          vigilanceDriveFileId: true,
          vigilanceFilename: true,
          extractedJson: true,
          cpConflict: true,
          status: true,
        },
      }),
      prisma.quote.findMany({
        where: { projectId: activeProject.id },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          quoteNumber: true,
          vendorName: true,
          amountHt: true,
          budgetLineId: true,
        },
      }),
      prisma.syncStatus.count({
        where: { projectId: activeProject.id, driftDetected: true },
      }),
      prisma.retroProposal.count({
        where: { projectId: activeProject.id, status: "PENDING" },
      }),
      prisma.retroTask.count({ where: { projectId: activeProject.id } }),
      prisma.retroTask.count({
        where: { projectId: activeProject.id, status: "TERMINE" },
      }),
      prisma.retroTask.count({
        where: {
          projectId: activeProject.id,
          status: { not: "TERMINE" },
          endDate: { lt: startOfParisTodayUtc() },
        },
      }),
      prisma.retroTask.findMany({
        where: {
          projectId: activeProject.id,
          status: { not: "TERMINE" },
        },
        orderBy: [{ endDate: "asc" }, { createdAt: "asc" }],
        take: 5,
        select: {
          id: true,
          tache: true,
          phase: true,
          owner: true,
          endDate: true,
          status: true,
        },
      }),
      prisma.retroTask.findMany({
        where: { projectId: activeProject.id },
        select: { phase: true },
        distinct: ["phase"],
        orderBy: [{ sheetRowIndex: "asc" }, { createdAt: "asc" }],
      }),
      prisma.user.findMany({
        select: { id: true, name: true, email: true },
        orderBy: { name: "asc" },
      }),
      prisma.retroTask.aggregate({
        where: { projectId: activeProject.id },
        _min: { startDate: true },
        _max: { endDate: true },
      }),
      prisma.retroTask.findMany({
        where: { projectId: activeProject.id, isMilestone: true },
        orderBy: [{ endDate: "asc" }, { createdAt: "asc" }],
        take: 12,
        select: { tache: true, phase: true, status: true },
      }),
      prisma.driveNode.findMany({
        where: {
          projectId: activeProject.id,
          isExtEligible: true,
          isFolder: true,
        },
        orderBy: { code: "asc" },
        take: 20,
        select: {
          code: true,
          name: true,
          syncStatus: { select: { validationStatus: true } },
        },
      }),
      currentUser
        ? prisma.projectMember.findUnique({
            where: {
              projectId_userId: {
                projectId: activeProject.id,
                userId: currentUser.id,
              },
            },
            select: { role: true },
          })
        : Promise.resolve(null),
    ]);

    budgetSoldHt = budgetLines.reduce((s, l) => s + l.saleTotalHt, 0);
    budgetPreOpHt = budgetLines.reduce((s, l) => s + l.preOpTotalHt, 0);
    budgetPostOpHt = budgetLines.reduce((s, l) => s + l.postOpTotalHt, 0);
    pendingInvoices = pendingInvoiceRows.filter(
      (i) => i.status === "PENDING_VALIDATION"
    ).length;
    cockpitBudgetLines = budgetLines.map((l) => ({
      id: l.id,
      category: l.category,
      objet: l.objet,
      preOpTotalHt: l.preOpTotalHt,
      postOpTotalHt: l.postOpTotalHt,
    }));
    cockpitQuotes = quoteRows;
    cockpitPendingInvoices = pendingInvoiceRows;
    extDrift = drift;
    retroProposals = proposals;
    totalTasks = tasksCount;
    doneTasks = tasksDoneCount;
    lateTasksCount = tasksLateCount;
    upcomingTasks = nextTasks;
    cockpitTaskPhases = phaseRows
      .map((r) => r.phase.trim())
      .filter((p) => p.length > 0);
    cockpitTeamUsers = teamUserRows;
    derivedStartDate = dateBounds._min.startDate
      ? dateBounds._min.startDate.toISOString().slice(0, 10)
      : "";
    derivedEndDate = dateBounds._max.endDate
      ? dateBounds._max.endDate.toISOString().slice(0, 10)
      : "";
    suggestedDeliverables = [
      ...milestoneRows.map((m) => ({
        title: m.tache,
        category: m.phase || "Jalon",
        validated: m.status === "TERMINE",
      })),
      ...extDriveNodes
        .filter((n) => n.code.split(".").length <= 2)
        .map((n) => ({
          title:
            n.name.replace(/^0?[1-9](?:\.\d+)?\.?\s*/, "").trim() || n.name,
          category: "Livrable Drive",
          validated: n.syncStatus?.validationStatus === "VALIDE_CLIENT",
        })),
    ];
    if (
      currentUser &&
      currentUser.role !== "ADMIN" &&
      activeProject.ownerId &&
      activeProject.ownerId !== currentUser.id &&
      membershipRow?.role === "VIEWER"
    ) {
      canEditFiche = false;
    }
  }

  // R4 cent-exact budget health badge (discreet indicator alongside Montant vendu HT)
  const preOpCents = toCents(budgetPreOpHt);
  const postOpCents = toCents(budgetPostOpHt);
  const rawBudgetPct =
    preOpCents > 0 ? Math.round((postOpCents / preOpCents) * 100) : 0;
  const budgetExactSold = preOpCents > 0 && postOpCents === preOpCents;
  const budgetOverrunStrict =
    preOpCents > 0 ? postOpCents > preOpCents : postOpCents > 0;
  const budgetWarning90 =
    preOpCents > 0 &&
    !budgetOverrunStrict &&
    !budgetExactSold &&
    postOpCents * 10 >= preOpCents * 9;
  const budgetPct = budgetOverrunStrict
    ? Math.max(101, rawBudgetPct)
    : budgetExactSold
      ? 100
      : budgetWarning90
        ? Math.min(99, Math.max(90, rawBudgetPct))
        : Math.min(89, Math.max(0, rawBudgetPct));

  const tasksPct =
    totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const parsedFiche = activeProject
    ? parseProjectFiche(activeProject.ficheJson, {
        clientName: activeProject.client,
        derivedStartDate,
        derivedEndDate,
      })
    : null;

  const timeline = computeTimelineState({
    startIso: parsedFiche?.startDate ?? "",
    endIso: parsedFiche?.endDate ?? "",
    todayIso: getParisTodayIso(),
    allTasksDone: totalTasks > 0 && doneTasks === totalTasks,
  });

  const urgentItems = [
    ...(lateTasksCount > 0
      ? [
          {
            href: "/retroplanning?filter=late",
            label: `${lateTasksCount} tâche${lateTasksCount > 1 ? "s" : ""} en retard`,
            cta: "Traiter",
            tone: "rose" as const,
            icon: Clock,
          },
        ]
      : []),
    ...(pendingInvoices > 0
      ? [
          {
            href: "/budget?tab=invoices",
            label: `${pendingInvoices} facture${pendingInvoices > 1 ? "s" : ""} à valider`,
            cta: "Valider",
            tone: "amber" as const,
            icon: Receipt,
          },
        ]
      : []),
    ...(retroProposals > 0
      ? [
          {
            href: "/retroplanning?tab=ai",
            label: `${retroProposals} suggestion${retroProposals > 1 ? "s" : ""} IA planning`,
            cta: "Examiner",
            tone: "violet" as const,
            icon: Sparkles,
          },
        ]
      : []),
    ...(extDrift > 0
      ? [
          {
            href: "/drive",
            label: `${extDrift} fichier${extDrift > 1 ? "s" : ""} à publier au client`,
            cta: "Publier",
            tone: "emerald" as const,
            icon: FolderGit2,
          },
        ]
      : []),
  ];

  const categoryMeta = activeProject
    ? PROJECT_CATEGORY_META[normalizeProjectCategory(activeProject.category)]
    : null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* 1. COMPACT PROJECT HERO BANNER */}
      {activeProject && parsedFiche ? (
        <ProjectHeroBanner
          key={`hero-${activeProject.id}`}
          projectId={activeProject.id}
          codeProjet={activeProject.codeProjet}
          client={activeProject.client}
          nomJeu={activeProject.nomJeu}
          categoryLabel={categoryMeta?.label ?? "Projet"}
          endDateLabel={timeline.endDateLabel}
          countdownLabel={timeline.countdownLabel}
          countdownTone={timeline.countdownTone}
          initialFiche={parsedFiche}
          canEdit={canEditFiche}
        />
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#1e1b4b] via-[#312e81] to-[#4338ca] px-6 py-6 text-white shadow-sm">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              Bienvenue sur GO L&apos;Intrus
            </h1>
            <p className="mt-1 text-xs text-white/80">
              Créez ou sélectionnez un projet pour ouvrir sa fiche de pilotage.
            </p>
          </div>
          <Link
            href="/projects"
            className="go-tactile inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
          >
            <FolderKanban className="h-4 w-4" />
            Créer mon premier projet
          </Link>
        </section>
      )}

      {/* Onboarding Banner (disappears once ready) */}
      {!setupComplete && (
        <section className="go-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border-indigo-500/25 bg-indigo-50/70 px-5 py-3.5 dark:border-indigo-400/25 dark:bg-indigo-500/[0.08]">
          <div className="flex items-center gap-3 text-xs text-indigo-950 dark:text-indigo-100">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
              <Settings className="h-4 w-4" />
            </span>
            <span>
              <strong>Configuration initiale :</strong>{" "}
              {!googleConn
                ? "connectez votre compte Google Workspace"
                : !geminiConfigured
                  ? "ajoutez votre clé IA Gemini"
                  : "créez ou ouvrez votre premier projet"}{" "}
              pour activer toutes les automatisations.
            </span>
          </div>
          <Link
            href={!googleConn || !geminiConfigured ? "/settings" : "/projects"}
            className="go-btn-primary go-tactile rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            Terminer la configuration
          </Link>
        </section>
      )}

      {/* 2. ACCÈS RAPIDES (TOUT EN HAUT — immédiatement actionnables sans scroll!) */}
      {activeProject && (
        <section
          data-testid="cockpit-quick-actions"
          aria-label="Actions rapides du projet"
          className="grid gap-3 md:grid-cols-3"
        >
          <CockpitInvoiceDropzone
            key={`dropzone-${activeProject.id}`}
            project={{
              id: activeProject.id,
              codeProjet: activeProject.codeProjet,
              client: activeProject.client,
              nomJeu: activeProject.nomJeu,
            }}
            allProjects={projects.map((p) => ({
              id: p.id,
              codeProjet: p.codeProjet,
              client: p.client,
              nomJeu: p.nomJeu,
            }))}
            budgetLines={cockpitBudgetLines}
            quotes={cockpitQuotes}
            initialPendingInvoices={cockpitPendingInvoices}
          />

          <CockpitQuoteDropzone
            key={`quote-dropzone-${activeProject.id}`}
            project={{
              id: activeProject.id,
              codeProjet: activeProject.codeProjet,
              client: activeProject.client,
              nomJeu: activeProject.nomJeu,
            }}
            allProjects={projects.map((p) => ({
              id: p.id,
              codeProjet: p.codeProjet,
              client: p.client,
              nomJeu: p.nomJeu,
            }))}
            budgetLines={cockpitBudgetLines}
          />

          {/* 3rd Quick Action Tile: Racine Drive + 1-click module shortcuts */}
          <div className="flex h-full flex-col justify-between rounded-xl border border-zinc-200/85 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/[0.08] dark:bg-[#15171E]">
            {activeProject.driveInternalRootId ? (
              <a
                href={`https://drive.google.com/drive/folders/${activeProject.driveInternalRootId}`}
                target="_blank"
                rel="noreferrer"
                data-testid="cockpit-drive-root-btn"
                className="group flex items-center justify-between gap-3 rounded-lg text-left"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 transition-colors group-hover:bg-indigo-600 group-hover:text-white dark:bg-indigo-400/15 dark:text-indigo-300 dark:group-hover:bg-indigo-500 dark:group-hover:text-white">
                    <FolderOpen className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-950 dark:text-white">
                      Ouvrir le Drive projet
                    </p>
                    <p className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      Dossier racine · CP {activeProject.codeProjet}
                    </p>
                  </div>
                </div>
                <ExternalLink className="h-4 w-4 shrink-0 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-300" />
              </a>
            ) : (
              <Link
                href="/drive"
                data-testid="cockpit-drive-root-btn"
                className="group flex items-center justify-between gap-3 rounded-lg text-left"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600 transition-colors group-hover:bg-indigo-600 group-hover:text-white dark:bg-white/[0.07] dark:text-zinc-300">
                    <FolderOpen className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-950 dark:text-white">
                      Ouvrir le Drive projet
                    </p>
                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      Configurer le dossier racine
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-300" />
              </Link>
            )}

            <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-zinc-100 pt-2.5 dark:border-white/[0.07]">
              <Link
                href="/budget"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-50 px-2 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-indigo-50 hover:text-indigo-700 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
              >
                <Wallet className="h-3 w-3" />
                Budget
              </Link>
              <Link
                href="/retroplanning"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-50 px-2 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-indigo-50 hover:text-indigo-700 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
              >
                <GanttChartSquare className="h-3 w-3" />
                Planning
              </Link>
              <Link
                href="/meetings"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-50 px-2 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-indigo-50 hover:text-indigo-700 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
              >
                <FileText className="h-3 w-3" />
                CR
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* 3. 3 KPI ESSENTIELS : MONTANT VENDU (HT) · DATE DE FIN · AVANCEMENT TÂCHES */}
      {activeProject && parsedFiche && (
        <section className="grid gap-4 md:grid-cols-3">
          {/* KPI 1 — Montant vendu (HT) */}
          <Link
            href="/budget"
            data-testid="cockpit-sold-budget-kpi"
            className="go-card go-card-interactive group flex flex-col justify-between rounded-2xl p-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
                    <Wallet className="h-3.5 w-3.5" />
                  </span>
                  Montant vendu (HT)
                </span>
                <span
                  data-testid="cockpit-budget-status-pill"
                  className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                    budgetOverrunStrict
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                      : budgetWarning90
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : budgetExactSold
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-indigo-500/10 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300"
                  }`}
                >
                  {budgetExactSold
                    ? "Soldé 100 %"
                    : budgetOverrunStrict
                      ? `Dépassement (${budgetPct}%)`
                      : budgetWarning90
                        ? `Vigilance ${budgetPct}%`
                        : budgetSoldHt > 0
                          ? "Chiffré HT"
                          : "À chiffrer"}
                </span>
              </div>
              <p className="mt-3.5 font-mono text-[30px] leading-none font-bold tracking-[-0.03em] tabular-nums text-zinc-950 dark:text-white">
                {budgetSoldHt > 0 ? formatEurCompact(budgetSoldHt) : "—"}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-[11px] font-medium text-zinc-500 dark:border-white/[0.06] dark:text-zinc-400">
              <span>
                {pendingInvoices > 0
                  ? `${pendingInvoices} facture${pendingInvoices > 1 ? "s" : ""} à valider`
                  : "Facturation à jour"}
              </span>
              <span className="inline-flex items-center gap-0.5 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-300">
                Budget
                <ArrowUpRight className="h-3 w-3" />
              </span>
            </div>
          </Link>

          {/* KPI 2 — Date de fin du projet */}
          <Link
            href="/retroplanning"
            data-testid="cockpit-end-date-kpi"
            className="go-card go-card-interactive group flex flex-col justify-between rounded-2xl p-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
                    <CalendarClock className="h-3.5 w-3.5" />
                  </span>
                  Date de fin
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                    timeline.countdownTone === "rose"
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                      : timeline.countdownTone === "amber"
                        ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                        : timeline.countdownTone === "emerald"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : timeline.countdownTone === "indigo"
                            ? "bg-indigo-500/10 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300"
                            : "bg-zinc-100 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300"
                  }`}
                >
                  {timeline.countdownLabel}
                </span>
              </div>
              <p className="mt-3.5 font-mono text-[26px] leading-none font-bold tracking-[-0.02em] tabular-nums text-zinc-950 dark:text-white">
                {timeline.endDateLabel}
              </p>
            </div>

            <div className="mt-4">
              {timeline.hasDates && (
                <div className="mb-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-white/[0.07]">
                  <div
                    style={{ width: `${timeline.timeProgressPct}%` }}
                    className={`h-full rounded-full ${
                      timeline.countdownTone === "rose"
                        ? "bg-rose-500"
                        : timeline.countdownTone === "amber"
                          ? "bg-amber-500"
                          : timeline.countdownTone === "emerald"
                            ? "bg-emerald-500"
                            : "bg-indigo-500"
                    }`}
                  />
                </div>
              )}
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <span className="tabular-nums">
                  Début : {formatIsoFrenchDate(parsedFiche.startDate)}
                </span>
                <span className="inline-flex items-center gap-0.5 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-300">
                  Planning
                  <ArrowUpRight className="h-3 w-3" />
                </span>
              </div>
            </div>
          </Link>

          {/* KPI 3 — Avancement tâches */}
          <Link
            href="/retroplanning"
            className="go-card go-card-interactive group flex flex-col justify-between rounded-2xl p-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300">
                    <ListChecks className="h-3.5 w-3.5" />
                  </span>
                  Avancement tâches
                </span>
                <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300">
                  {tasksPct}%
                </span>
              </div>
              <div className="mt-3.5 flex items-baseline gap-2">
                <p className="font-mono text-[30px] leading-none font-bold tracking-[-0.03em] tabular-nums text-zinc-950 dark:text-white">
                  {doneTasks}
                </p>
                <span className="font-mono text-sm font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
                  / {totalTasks} terminées
                </span>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-white/[0.07]">
                <div
                  style={{ width: `${tasksPct}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <span
                  className={
                    lateTasksCount > 0
                      ? "font-semibold text-rose-600 dark:text-rose-400"
                      : ""
                  }
                >
                  {lateTasksCount > 0
                    ? `${lateTasksCount} en retard`
                    : "Dans les temps"}
                </span>
                <span className="inline-flex items-center gap-0.5 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-300">
                  Tâches
                  <ArrowUpRight className="h-3 w-3" />
                </span>
              </div>
            </div>
          </Link>
        </section>
      )}

      {/* 4. PRIORITÉS COMPACTES (uniquement déployé s'il y a des actions urgentes) */}
      {activeProject &&
        (urgentItems.length > 0 ? (
          <section className="go-card rounded-2xl p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <h2 className="text-xs font-bold tracking-wide text-zinc-900 uppercase dark:text-white">
                À traiter en priorité
              </h2>
              <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-rose-600 dark:text-rose-300">
                {urgentItems.length}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {urgentItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    className={`group flex items-center justify-between gap-3 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-3.5 py-2.5 text-xs transition-all hover:border-zinc-300 hover:bg-white dark:border-white/[0.06] dark:bg-white/[0.025] dark:hover:border-white/[0.12] dark:hover:bg-white/[0.05] ${
                      item.tone === "rose"
                        ? "border-l-2 border-l-rose-500"
                        : item.tone === "amber"
                          ? "border-l-2 border-l-amber-500"
                          : item.tone === "violet"
                            ? "border-l-2 border-l-violet-500"
                            : "border-l-2 border-l-emerald-500"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5 font-semibold text-zinc-800 dark:text-zinc-100">
                      <Icon className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-600 ring-1 ring-zinc-200/80 transition-colors group-hover:bg-indigo-600 group-hover:text-white group-hover:ring-indigo-600 dark:bg-white/[0.06] dark:text-indigo-300 dark:ring-white/[0.08]">
                      {item.cta}
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-50/60 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-500/[0.07] dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              <strong>Rien d&apos;urgent</strong> — aucune tâche en retard,
              aucune facture en attente et livrables client à jour.
            </span>
          </div>
        ))}

      {/* 5. CORPS OPÉRATIONNEL 2 COLONNES (Fiche lisible à gauche · Tâches & Activité à droite) */}
      {activeProject && parsedFiche && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* LEFT (7 cols): Fiche Projet lisible & éditable par onglets */}
          <div className="min-w-0 lg:col-span-7">
            <ProjectFicheCard
              key={`fiche-${activeProject.id}`}
              projectId={activeProject.id}
              codeProjet={activeProject.codeProjet}
              initialFiche={parsedFiche}
              initialAuditLogs={recentLogs.map((l) => ({
                id: l.id,
                actor: l.actor,
                action: l.action,
                detailsJson: l.detailsJson,
                createdAt: l.createdAt.toISOString(),
              }))}
              suggestedDeliverables={suggestedDeliverables}
              canEdit={canEditFiche}
            />
          </div>

          {/* RIGHT (5 cols): Prochaines tâches + Activité récente compacte */}
          <div className="min-w-0 space-y-5 lg:col-span-5">
            <UpcomingTasksCard
              key={activeProject.id}
              projectId={activeProject.id}
              phases={cockpitTaskPhases}
              initialTasks={upcomingTasks.map((t) => ({
                id: t.id,
                tache: t.tache,
                phase: t.phase,
                owner: t.owner,
                endDate: t.endDate ? t.endDate.toISOString() : null,
                status: t.status,
              }))}
            />
            <CockpitTaskCreator
              key={`task-modal-${activeProject.id}`}
              projectId={activeProject.id}
              projectLabel={`${activeProject.client} — ${activeProject.nomJeu}`}
              phases={cockpitTaskPhases}
              teamUsers={cockpitTeamUsers}
              currentUserId={currentUser?.id ?? null}
              hideTrigger
            />

            {recentLogs.length > 0 && (
              <section className="go-card rounded-2xl p-5">
                <div className="mb-3.5 flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
                  <h2 className="text-xs font-bold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
                    Activité récente
                  </h2>
                </div>
                <div className="relative space-y-3 pl-4 before:absolute before:top-1.5 before:bottom-1.5 before:left-[5px] before:w-px before:bg-zinc-200 dark:before:bg-white/[0.08]">
                  {recentLogs.slice(0, 5).map((log, idx) => (
                    <div
                      key={log.id}
                      className="relative flex items-baseline justify-between gap-2 text-xs"
                    >
                      <span
                        className={`absolute top-1.5 -left-4 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[#111216] ${
                          idx === 0
                            ? "bg-indigo-500"
                            : "bg-zinc-300 dark:bg-zinc-600"
                        }`}
                      />
                      <span className="truncate text-zinc-700 dark:text-zinc-300">
                        {formatAuditActionFr(log.action)}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                        {formatShortDate(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
