import { cookies } from "next/headers";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderGit2,
  FolderKanban,
  FolderOpen,
  ListChecks,
  Presentation,
  Receipt,
  Settings,
  Sparkles,
  TrendingUp,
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
import { CockpitWorkspaceHub } from "@/components/cockpit/CockpitWorkspaceHub";
import {
  ProjectFicheCard,
  type SuggestedDeliverableOption,
} from "@/components/cockpit/ProjectFicheCard";
import { Studio3DDiorama } from "@/components/cockpit/Studio3DDiorama";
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
import { startOfParisTodayUtc } from "@/lib/shared/dates";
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

function extractFirstName(
  name: string | null | undefined,
  email: string | null | undefined
): string | null {
  const raw = (name ?? "").trim();
  if (raw) {
    const firstToken = raw.split(/\s+/)[0]?.split(".")[0]?.trim() ?? "";
    if (firstToken) {
      return firstToken.charAt(0).toUpperCase() + firstToken.slice(1);
    }
  }
  const local = (email ?? "").split("@")[0]?.trim() ?? "";
  if (!local) return null;
  const parts = local
    .replace(/[._-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const candidate = parts.find((p) => p.length > 1) ?? parts[0] ?? "";
  return candidate
    ? candidate.charAt(0).toUpperCase() + candidate.slice(1)
    : null;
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

  const targetId = sp.projectId || cookieProjectId || currentUser?.lastActiveProjectId;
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
  let forecastCostHt = 0;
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
  let meetingsCount = 0;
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
      projectMeetingsCount,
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
      prisma.meetingNote.count({ where: { projectId: activeProject.id } }),
    ]);

    budgetSoldHt = budgetLines.reduce((s, l) => s + l.saleTotalHt, 0);
    budgetPreOpHt = budgetLines.reduce((s, l) => s + l.preOpTotalHt, 0);
    budgetPostOpHt = budgetLines.reduce((s, l) => s + l.postOpTotalHt, 0);
    forecastCostHt = budgetLines.reduce(
      (s, l) => s + Math.max(l.preOpTotalHt, l.postOpTotalHt),
      0
    );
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
    meetingsCount = projectMeetingsCount;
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
          title: n.name.replace(/^0?[1-9](?:\.\d+)?\.?\s*/, "").trim() || n.name,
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
  const forecastMarginHt = budgetSoldHt - forecastCostHt;
  const forecastMarginPct =
    budgetSoldHt > 0
      ? Math.round((forecastMarginHt / budgetSoldHt) * 1000) / 10
      : 0;
  const hasBudgetData = budgetSoldHt > 0 || budgetPreOpHt > 0;
  const marginTone: "emerald" | "amber" | "rose" | "slate" =
    !hasBudgetData
      ? "slate"
      : forecastMarginHt < 0
        ? "rose"
        : forecastMarginPct >= 30
          ? "emerald"
          : "amber";
  const marginBadgeLabel =
    marginTone === "slate"
      ? "Non chiffré"
      : marginTone === "rose"
        ? "Sous tension"
        : marginTone === "emerald"
          ? "Saine"
          : "Vigilance";
  const tasksPct =
    totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const urgentItems = [
    ...(lateTasksCount > 0
      ? [
          {
            href: "/retroplanning?filter=late",
            label: `${lateTasksCount} tâche${lateTasksCount > 1 ? "s" : ""} dont l'échéance est dépassée`,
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
            label: `${pendingInvoices} facture${pendingInvoices > 1 ? "s" : ""} en attente de validation`,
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
            label: `${retroProposals} suggestion${retroProposals > 1 ? "s" : ""} IA pour le planning`,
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
            label: `${extDrift} fichier${extDrift > 1 ? "s" : ""} prêt${extDrift > 1 ? "s" : ""} à publier au client`,
            cta: "Publier",
            tone: "emerald" as const,
            icon: FolderGit2,
          },
        ]
      : []),
  ];

  const firstName = extractFirstName(currentUser?.name, currentUser?.email);

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      {/* 1. STUDIO COMMAND HEADER */}
      <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/90 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]" />
              {firstName ? `Bonjour ${firstName}` : "Cockpit Studio"}
            </span>
            {activeProject && (
              <>
                <span className="rounded-full border border-indigo-500/25 bg-indigo-500/[0.08] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-indigo-700 dark:border-indigo-400/25 dark:bg-indigo-400/[0.12] dark:text-indigo-300">
                  CP {activeProject.codeProjet}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    PROJECT_CATEGORY_META[
                      normalizeProjectCategory(activeProject.category)
                    ].badgeClass
                  }`}
                >
                  {
                    PROJECT_CATEGORY_META[
                      normalizeProjectCategory(activeProject.category)
                    ].label
                  }
                </span>
              </>
            )}
          </div>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-[-0.03em] text-zinc-950 sm:text-[32px] sm:leading-[1.12] dark:text-white">
            {activeProject
              ? `${activeProject.client} — ${activeProject.nomJeu}`
              : "Bienvenue sur GO L'Intrus"}
          </h1>
        </div>

        {activeProject ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/budget"
              className="go-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:border-white/[0.16] dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <Wallet className="h-3.5 w-3.5 text-zinc-400" />
              Budget
            </Link>
            <Link
              href="/weeklys"
              className="go-btn-primary go-tactile inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <Presentation className="h-4 w-4" />
              Préparer le Weekly
            </Link>
          </div>
        ) : (
          <Link
            href="/projects"
            className="go-btn-primary go-tactile inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <FolderKanban className="h-4 w-4" />
            Créer mon premier projet
          </Link>
        )}
      </div>

      {/* Onboarding Banner (disappears once ready) */}
      {!setupComplete && (
        <section className="go-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border-indigo-500/25 bg-indigo-50/70 px-5 py-4 dark:border-indigo-400/25 dark:bg-indigo-500/[0.08]">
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

      {/* 1B. FICHE PROJET (FORMAT RÉDUIT / FORMAT COMPLET) */}
      {activeProject && (
        <ProjectFicheCard
          key={`fiche-${activeProject.id}`}
          projectId={activeProject.id}
          codeProjet={activeProject.codeProjet}
          budgetSoldHt={budgetSoldHt}
          initialFiche={parseProjectFiche(activeProject.ficheJson, {
            clientName: activeProject.client,
            derivedStartDate,
            derivedEndDate,
          })}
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
      )}

      {/* 2. EXECUTIVE BENTO KPI STRIP (3 elevated studio metric cards) */}
      {activeProject && (
        <section className="grid gap-4 md:grid-cols-3">
          {/* Planning Health */}
          <Link
            href="/retroplanning"
            className="go-card go-card-interactive group relative flex flex-col justify-between overflow-hidden rounded-2xl p-6"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
                    <ListChecks className="h-3.5 w-3.5" />
                  </span>
                  Avancement tâches
                </span>
                <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
                  {tasksPct}%
                </span>
              </div>
              <div className="mt-4 flex items-baseline gap-2">
                <p className="font-mono text-[32px] leading-none font-bold tracking-[-0.04em] tabular-nums text-zinc-950 dark:text-white">
                  {doneTasks}
                </p>
                <span className="font-mono text-sm font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
                  / {totalTasks} terminées
                </span>
              </div>
            </div>

            <div className="mt-5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-white/[0.07]">
                <div
                  style={{ width: `${tasksPct}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-[width] duration-300 ease-out-quint"
                />
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <span>
                  {lateTasksCount > 0
                    ? `${lateTasksCount} en retard`
                    : "Dans les temps"}
                </span>
                <span className="inline-flex items-center gap-0.5 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:text-zinc-500 dark:group-hover:text-indigo-300">
                  Planning
                  <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </div>
            </div>
          </Link>

          {/* Budget Consumption */}
          <Link
            href="/budget"
            title="Compare vos dépenses réelles validées (Post-Op) au coût prévu avant l'opération (Pre-Op), hors taxes."
            className="go-card go-card-interactive group relative flex flex-col justify-between overflow-hidden rounded-2xl p-6"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
                    <Wallet className="h-3.5 w-3.5" />
                  </span>
                  Coûts engagés (HT)
                </span>
                <span
                  data-testid="cockpit-budget-status-pill"
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                    budgetOverrunStrict
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                      : budgetWarning90
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : budgetExactSold
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-sky-500/12 text-sky-700 dark:text-sky-300"
                  }`}
                >
                  {budgetExactSold
                    ? "Soldé 100 %"
                    : budgetOverrunStrict
                      ? `Dépassement (${budgetPct}%)`
                      : budgetWarning90
                        ? `Vigilance ${budgetPct}%`
                        : `${budgetPct}%`}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <p className="whitespace-nowrap font-mono text-[32px] leading-none font-bold tracking-[-0.04em] tabular-nums text-zinc-950 dark:text-white">
                  {formatEurCompact(budgetPostOpHt)}
                </p>
                <span className="whitespace-nowrap font-mono text-xs font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
                  / {formatEurCompact(budgetPreOpHt)} prévu
                </span>
              </div>
            </div>

            <div className="mt-5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-white/[0.07]">
                <div
                  style={{ width: `${Math.min(100, budgetPct)}%` }}
                  className={`h-full rounded-full transition-[width] duration-300 ease-out-quint ${
                    budgetOverrunStrict
                      ? "bg-gradient-to-r from-rose-500 to-rose-600"
                      : budgetWarning90
                        ? "bg-gradient-to-r from-amber-400 to-amber-500"
                        : budgetExactSold
                          ? "bg-gradient-to-r from-emerald-400 to-emerald-500"
                          : "bg-gradient-to-r from-sky-400 to-indigo-500"
                  }`}
                />
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <span>
                  {pendingInvoices > 0
                    ? `${pendingInvoices} facture${pendingInvoices > 1 ? "s" : ""} à valider`
                    : "Facturation à jour"}
                </span>
                <span className="inline-flex items-center gap-0.5 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:text-zinc-500 dark:group-hover:text-indigo-300">
                  Budget
                  <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </div>
            </div>
          </Link>

          {/* Forecast Margin (Atterrissage) */}
          <Link
            href="/budget"
            className="go-card go-card-interactive group relative flex flex-col justify-between overflow-hidden rounded-2xl p-6"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-lg ${
                      marginTone === "emerald"
                        ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
                        : marginTone === "amber"
                          ? "bg-amber-500/12 text-amber-600 dark:text-amber-300"
                          : marginTone === "rose"
                            ? "bg-rose-500/12 text-rose-600 dark:text-rose-300"
                            : "bg-zinc-500/10 text-zinc-500 dark:text-zinc-400"
                    }`}
                  >
                    <TrendingUp className="h-3.5 w-3.5" />
                  </span>
                  Marge à terminaison
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    marginTone === "slate"
                      ? "bg-zinc-100 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300"
                      : marginTone === "emerald"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : marginTone === "amber"
                          ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {marginBadgeLabel}
                </span>
              </div>
              <p
                className={`mt-4 font-mono text-[32px] leading-none font-bold tracking-[-0.04em] tabular-nums ${
                  marginTone === "slate"
                    ? "text-zinc-400 dark:text-zinc-500"
                    : marginTone === "emerald"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : marginTone === "amber"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {hasBudgetData ? `${forecastMarginPct.toFixed(1)}%` : "—"}
              </p>
            </div>

            <div className="mt-5 border-t border-zinc-100 pt-3 dark:border-white/[0.06]">
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <span className="truncate tabular-nums">
                  {formatEurCompact(forecastMarginHt)} /{" "}
                  {formatEurCompact(budgetSoldHt)} vendu
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 text-zinc-400 transition-colors group-hover:text-indigo-600 dark:text-zinc-500 dark:group-hover:text-indigo-300">
                  Détails
                  <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </div>
            </div>
          </Link>
        </section>
      )}

      {/* 2A. SUITE GOOGLE WORKSPACE CONNECTÉE (Smart Chips contextuels au-dessus de la ligne de flottaison) */}
      {activeProject && (
        <CockpitWorkspaceHub
          projectCode={activeProject.codeProjet}
          driveInternalRootId={activeProject.driveInternalRootId}
          driveExternalRootId={activeProject.driveExternalRootId}
          budgetSheetId={activeProject.budgetSheetId}
          retroplanningSheetId={activeProject.retroplanningSheetId}
          weeklyTemplateSlidesId={activeProject.weeklyTemplateSlidesId}
          calendarId={activeProject.calendarId}
          pendingInvoices={pendingInvoices}
          extDrift={extDrift}
          meetingsCount={meetingsCount}
        />
      )}

      {/* 2B. INTERACTIVE 3D STUDIO DIORAMA (replié par défaut pour privilégier les priorités) */}
      {activeProject && (
        <Studio3DDiorama
          projectName={`${activeProject.client} — ${activeProject.nomJeu}`}
          codeProjet={activeProject.codeProjet}
          tasksPct={tasksPct}
          doneTasks={doneTasks}
          totalTasks={totalTasks}
          pendingInvoices={pendingInvoices}
          tasks={upcomingTasks.map((t) => ({
            tache: t.tache,
            owner: t.owner,
            status: t.status,
          }))}
        />
      )}

      {/* 3. ACTIONABLE 2-COLUMN COCKPIT (min-w-0 prevents mobile overflow!) */}
      {activeProject && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* LEFT (8 cols): Priorities + Upcoming Tasks */}
          <div className="min-w-0 space-y-6 lg:col-span-8">
            {/* Attention / Priorities */}
            <section className="go-card rounded-2xl p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
                    À traiter en priorité
                  </h2>
                  {urgentItems.length > 0 && (
                    <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-rose-600 dark:text-rose-300">
                      {urgentItems.length}
                    </span>
                  )}
                </div>
                {urgentItems.length === 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Rien d&apos;urgent
                  </span>
                )}
              </div>

              {urgentItems.length === 0 ? (
                <div className="flex items-center gap-3 rounded-xl border border-emerald-500/15 bg-emerald-500/[0.04] px-4 py-3 text-xs text-zinc-600 dark:border-emerald-400/15 dark:bg-emerald-500/[0.06] dark:text-zinc-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Aucune facture bloquée, aucune tâche en retard et tous vos
                    livrables client sont à jour.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  {urgentItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        className={`group flex items-center justify-between gap-3 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-3.5 py-3 text-xs transition-all hover:border-zinc-300 hover:bg-white dark:border-white/[0.06] dark:bg-white/[0.025] dark:hover:border-white/[0.12] dark:hover:bg-white/[0.05] ${
                          item.tone === "rose"
                            ? "border-l-2 border-l-rose-500"
                            : item.tone === "amber"
                              ? "border-l-2 border-l-amber-500"
                              : item.tone === "violet"
                                ? "border-l-2 border-l-violet-500"
                                : "border-l-2 border-l-emerald-500"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-3 font-medium text-zinc-800 dark:text-zinc-100">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              item.tone === "rose"
                                ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                                : item.tone === "amber"
                                  ? "bg-amber-500/12 text-amber-700 dark:text-amber-400"
                                  : item.tone === "violet"
                                    ? "bg-violet-500/12 text-violet-600 dark:text-violet-400"
                                    : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="truncate text-[13px] font-semibold">
                            {item.label}
                          </span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-600 ring-1 ring-zinc-200/80 transition-all group-hover:bg-indigo-600 group-hover:text-white group-hover:ring-indigo-600 dark:bg-white/[0.06] dark:text-indigo-300 dark:ring-white/[0.08] dark:group-hover:bg-indigo-500 dark:group-hover:text-white">
                          {item.cta}
                          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Next Tasks (Interactive 1-click Asana-style completion!) */}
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
            {/* Modal-only task creator listener for UpcomingTasksCard "+ Nouvelle tâche" & "Plus d'options" */}
            <CockpitTaskCreator
              key={`task-modal-${activeProject.id}`}
              projectId={activeProject.id}
              projectLabel={`${activeProject.client} — ${activeProject.nomJeu}`}
              phases={cockpitTaskPhases}
              teamUsers={cockpitTeamUsers}
              currentUserId={currentUser?.id ?? null}
              hideTrigger
            />
          </div>

          {/* RIGHT (4 cols): Studio Quick Dock + Vertical Activity Rail */}
          <div className="min-w-0 space-y-6 lg:col-span-4">
            <section className="go-card rounded-2xl p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
                  Accès rapides
                </h2>
                <span className="font-mono text-[11px] font-semibold tracking-[0.08em] text-[var(--go-muted)] uppercase">
                  Studio Dock
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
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
                {activeProject.driveInternalRootId ? (
                  <a
                    href={`https://drive.google.com/drive/folders/${activeProject.driveInternalRootId}`}
                    target="_blank"
                    rel="noreferrer"
                    data-testid="cockpit-drive-root-btn"
                    className="go-tactile group col-span-2 flex items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 text-xs font-semibold text-zinc-800 hover:border-indigo-400/50 hover:bg-indigo-50/40 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-100 dark:hover:border-indigo-400/40 dark:hover:bg-indigo-500/[0.08]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900/5 text-indigo-600 transition-colors group-hover:bg-indigo-600 group-hover:text-white dark:bg-white/[0.07] dark:text-indigo-300 dark:group-hover:bg-indigo-500 dark:group-hover:text-white">
                        <FolderOpen className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-zinc-900 dark:text-white">
                          Racine Drive du projet
                        </p>
                        <p className="truncate font-mono text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                          Google Drive · CP {activeProject.codeProjet}
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="h-4 w-4 shrink-0 text-zinc-400 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-600 dark:group-hover:text-indigo-300" />
                  </a>
                ) : (
                  <Link
                    href="/drive"
                    data-testid="cockpit-drive-root-btn"
                    className="go-tactile group col-span-2 flex items-center justify-between gap-3 rounded-xl border border-dashed border-zinc-300/80 bg-zinc-50/50 p-3.5 text-xs font-semibold text-zinc-700 hover:border-indigo-400/60 hover:bg-indigo-50/30 dark:border-white/[0.1] dark:bg-white/[0.02] dark:text-zinc-200 dark:hover:border-indigo-400/40 dark:hover:bg-indigo-500/[0.07]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-200/70 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400">
                        <FolderOpen className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-zinc-900 dark:text-white">
                          Racine Drive du projet
                        </p>
                        <p className="truncate text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                          Aucun dossier Drive lié · configurer
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600 dark:group-hover:text-indigo-300" />
                  </Link>
                )}
              </div>
            </section>

            {recentLogs.length > 0 && (
              <section className="go-card rounded-2xl p-5 sm:p-6">
                <div className="mb-4 flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
                  <h2 className="font-mono text-[11px] font-semibold tracking-[0.1em] text-zinc-500 uppercase dark:text-zinc-400">
                    Activité récente
                  </h2>
                </div>
                <div className="relative space-y-3.5 pl-4 before:absolute before:top-1.5 before:bottom-1.5 before:left-[5px] before:w-px before:bg-zinc-200 dark:before:bg-white/[0.08]">
                  {recentLogs.map((log, idx) => (
                    <div
                      key={log.id}
                      className="relative flex items-baseline justify-between gap-2 text-xs"
                    >
                      <span
                        className={`absolute top-1.5 -left-4 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[#111216] ${
                          idx === 0
                            ? "bg-indigo-500 shadow-[0_0_6px_rgba(99,102,241,0.7)]"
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
