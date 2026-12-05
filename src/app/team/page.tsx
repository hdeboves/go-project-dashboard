"use client";

import {
  BarChart3,
  Clock,
  Crown,
  DatabaseBackup,
  Download,
  ExternalLink,
  FileCheck2,
  FolderKanban,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AvatarDisplay } from "@/components/AvatarDisplay";
import {
  Badge,
  type BadgeTone,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  SkeletonCard,
  Tabs,
  type TabItem,
} from "@/components/ui";
import {
  MANDATORY_ACCOUNTING_CC,
  MANDATORY_ACCOUNTING_TO,
  USER_ROLES,
  USER_ROLE_META,
  normalizeUserRole,
  type UserRole,
} from "@/lib/auth/roles";
import {
  formatAuditActionFr,
  formatAuditDetailsFr,
} from "@/lib/shared/audit-labels";
import { showToast } from "@/lib/toast";

interface DirectoryUser {
  id: string;
  email: string;
  name: string;
  jobTitle: string | null;
  role: "ADMIN" | "MEMBER" | string;
  avatarId: string;
  avatarBg: string;
  createdAt: string;
  ownedProjectsCount: number;
  sharedProjectsCount: number;
}

interface BackupRecord {
  id: string;
  trigger: string;
  executionId: string | null;
  status: string;
  projectsCount: number;
  usersCount: number;
  invoicesCount: number;
  quotesCount: number;
  sizeBytes: number;
  createdBy: string | null;
  createdAt: string;
}

interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  detailsJson: string;
  project: {
    codeProjet: string;
    client: string;
    nomJeu: string;
  } | null;
  createdAt: string;
}

interface WorkloadRow {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    avatarId: string;
    avatarBg: string;
  };
  ownedProjectsCount: number;
  sharedProjectsCount: number;
  totalActiveProjects: number;
  openTasksCount: number;
  lateTasksCount: number;
  managedSoldHt: number;
  projects: Array<{
    id: string;
    codeProjet: string;
    client: string;
    nomJeu: string;
  }>;
}

interface VendorRow {
  id: string;
  name: string;
  siret: string | null;
  email: string | null;
  vigilanceDriveFileId: string | null;
  vigilanceFilename: string | null;
  vigilanceUploadedAt: string | null;
  vigilanceValidUntil: string | null;
  vigilanceStatus: "VALID" | "EXPIRING_SOON" | "EXPIRED" | "MISSING";
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function formatDateTimeFr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDateFr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function roleBadgeTone(role: UserRole): BadgeTone {
  switch (role) {
    case "ADMIN":
      return "primary";
    case "CHEF_DE_PROJET":
      return "brand-intrus";
    case "COMPTA":
      return "success";
    default:
      return "neutral";
  }
}

export default function TeamAndAdminPage() {
  const [activeTab, setActiveTab] = useState<
    "team" | "workload" | "vendors" | "backups" | "audit"
  >("team");
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<DirectoryUser | null>(null);
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [workload, setWorkload] = useState<WorkloadRow[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [scheduleLabel, setScheduleLabel] = useState(
    "Chaque lundi à 04h00 (heure de Paris)"
  );
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);

  const [searchTeam, setSearchTeam] = useState("");
  const [searchAudit, setSearchAudit] = useState("");
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [runningBackup, setRunningBackup] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const isAdmin = !currentUser || currentUser.role === "ADMIN";
  const canEditRoles = currentUser?.role === "ADMIN";

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, wRes, vRes] = await Promise.all([
        fetch("/api/users", { cache: "no-store" }),
        fetch("/api/team/workload", { cache: "no-store" }),
        fetch("/api/vendors", { cache: "no-store" }),
      ]);
      if (wRes.ok) {
        const wJson = (await wRes.json()) as { workload?: WorkloadRow[] };
        setWorkload(wJson.workload ?? []);
      }
      if (vRes.ok) {
        const vJson = (await vRes.json()) as { vendors?: VendorRow[] };
        setVendors(vJson.vendors ?? []);
      }
      if (usersRes.ok) {
        const json = (await usersRes.json()) as {
          currentUser: DirectoryUser | null;
          users: DirectoryUser[];
        };
        setCurrentUser(json.currentUser);
        setUsers(json.users ?? []);

        const allowAdmin =
          !json.currentUser || json.currentUser.role === "ADMIN";
        if (allowAdmin) {
          const [bRes, aRes] = await Promise.all([
            fetch("/api/admin/backups", { cache: "no-store" }),
            fetch("/api/admin/audit", { cache: "no-store" }),
          ]);
          if (bRes.ok) {
            const bJson = (await bRes.json()) as {
              schedule?: { humanLabel?: string };
              backups?: BackupRecord[];
            };
            setBackups(bJson.backups ?? []);
            if (bJson.schedule?.humanLabel) {
              setScheduleLabel(bJson.schedule.humanLabel);
            }
          }
          if (aRes.ok) {
            const aJson = (await aRes.json()) as { logs?: AuditEntry[] };
            setAuditLogs(aJson.logs ?? []);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadAll();
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadAll]);

  async function handleRoleChange(u: DirectoryUser, nextRole: UserRole) {
    if (normalizeUserRole(u.role) === nextRole) return;
    setUpdatingRoleId(u.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: u.id, role: nextRole }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Impossible de modifier le rôle.",
        });
      } else {
        const msg = `${u.name} est désormais ${USER_ROLE_META[nextRole].label}.`;
        setFeedback({ type: "success", text: msg });
        showToast(msg);
        await loadAll();
      }
    } finally {
      setUpdatingRoleId(null);
    }
  }

  async function handleRunManualBackup() {
    setRunningBackup(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/backups", { method: "POST" });
      const json = (await res.json()) as {
        error?: string;
        backup?: {
          projectsCount?: number;
          invoicesCount?: number;
          quotesCount?: number;
        };
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Impossible de lancer le backup.",
        });
      } else {
        const b = json.backup;
        const msg = `Backup créé (${b?.projectsCount ?? 0} projets, ${b?.quotesCount ?? 0} devis, ${b?.invoicesCount ?? 0} factures).`;
        setFeedback({ type: "success", text: msg });
        showToast(msg);
        await loadAll();
      }
    } finally {
      setRunningBackup(false);
    }
  }

  const filteredUsers = useMemo(() => {
    const q = searchTeam.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.jobTitle ?? "").toLowerCase().includes(q)
    );
  }, [users, searchTeam]);

  const filteredLogs = useMemo(() => {
    const q = searchAudit.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.actor.toLowerCase().includes(q) ||
        (l.project?.codeProjet ?? "").toLowerCase().includes(q) ||
        (l.project?.client ?? "").toLowerCase().includes(q) ||
        l.detailsJson.toLowerCase().includes(q)
    );
  }, [auditLogs, searchAudit]);

  const adminCount = users.filter((u) => u.role === "ADMIN").length;
  const latestBackup = backups[0] ?? null;

  const tabItems: TabItem[] = useMemo(() => {
    const base: TabItem[] = [
      {
        id: "team",
        label: "Annuaire",
        badge: users.length,
        icon: <Users className="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: "workload",
        label: "Charge Équipe",
        badge: workload.length,
        icon: <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: "vendors",
        label: "Coffre URSSAF",
        badge: vendors.length,
        icon: <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />,
      },
    ];
    if (isAdmin) {
      base.push(
        {
          id: "backups",
          label: "Backups",
          badge: backups.length,
          icon: <DatabaseBackup className="h-3.5 w-3.5" aria-hidden="true" />,
        },
        {
          id: "audit",
          label: "Journal d'audit",
          badge: auditLogs.length,
          icon: <History className="h-3.5 w-3.5" aria-hidden="true" />,
        }
      );
    }
    return base;
  }, [
    users.length,
    workload.length,
    vendors.length,
    isAdmin,
    backups.length,
    auditLogs.length,
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
            Équipe &amp; Administration
          </h1>
          <p className="mt-1 text-sm text-[var(--go-muted)]">
            Consultez l&apos;annuaire des membres du hub, gérez les rôles
            administrateurs, les backups hebdomadaires et le journal d&apos;audit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/projects"
            className="go-tactile inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--go-text)] shadow-2xs hover:bg-[var(--go-surface-subtle)] sm:min-h-9"
          >
            <FolderKanban
              className="h-3.5 w-3.5 text-[var(--go-primary)]"
              aria-hidden="true"
            />
            Portefeuille projets
          </Link>
          <Link
            href="/profile"
            className="go-tactile inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--go-text)] shadow-2xs hover:bg-[var(--go-surface-subtle)] sm:min-h-9"
          >
            <Sparkles
              className="h-3.5 w-3.5 text-[var(--go-primary)]"
              aria-hidden="true"
            />
            Modèles vierges &amp; Profil
          </Link>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <Card as="section" padding="none" className="overflow-hidden">
        <div className="grid divide-y divide-[var(--go-border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-4">
            <p className="text-[11px] font-semibold text-[var(--go-muted)]">
              Utilisateurs inscrits
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--go-text)]">
              {users.length}
            </p>
            <p className="mt-1 text-[11px] text-[var(--go-muted)]">
              <span className="font-mono font-semibold tabular-nums text-[var(--go-primary)]">
                {adminCount}
              </span>{" "}
              admin{adminCount > 1 ? "s" : ""} ·{" "}
              <span className="font-mono tabular-nums">
                {users.length - adminCount}
              </span>{" "}
              membre{users.length - adminCount > 1 ? "s" : ""}
            </p>
          </div>

          <div className="px-5 py-4">
            <p className="text-[11px] font-semibold text-[var(--go-muted)]">
              Backup hebdomadaire auto
            </p>
            <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--go-text)]">
              {latestBackup
                ? formatDateTimeFr(latestBackup.createdAt)
                : "Aucun backup encore"}
            </p>
            <p className="mt-1 text-[11px] text-[var(--go-muted)]">
              {scheduleLabel}
            </p>
          </div>

          <div className="px-5 py-4">
            <p className="text-[11px] font-semibold text-[var(--go-muted)]">
              Votre rôle actuel
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              {currentUser?.role === "ADMIN" ? (
                <Badge
                  tone="primary"
                  size="md"
                  icon={<Crown className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Administrateur
                </Badge>
              ) : currentUser ? (
                <Badge
                  tone="neutral"
                  size="md"
                  icon={
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  }
                >
                  Membre
                </Badge>
              ) : (
                <Link
                  href="/profile"
                  className="inline-flex min-h-11 items-center gap-1 rounded-full border border-amber-600/25 bg-[var(--go-warning-container)] px-3 py-1 text-xs font-semibold text-[#92400E] hover:brightness-95 sm:min-h-7 dark:text-amber-300"
                >
                  Se connecter sur Profil
                </Link>
              )}
            </div>
            <p className="mt-1 text-[11px] text-[var(--go-muted)]">
              {isAdmin
                ? "Accès complet : rôles, backups, audit et vue globale."
                : "Vous voyez l'annuaire équipe et vos projets partagés."}
            </p>
          </div>
        </div>
      </Card>

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs ${
            feedback.type === "success"
              ? "border-emerald-600/25 bg-[var(--go-success-container)] text-[#047857] dark:text-emerald-300"
              : "border-rose-600/25 bg-[var(--go-danger-container)] text-[var(--go-danger-on-container)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          items={tabItems}
          value={activeTab}
          onChange={(id) =>
            setActiveTab(
              id as "team" | "workload" | "vendors" | "backups" | "audit"
            )
          }
          variant="underline"
          ariaLabel="Sections Équipe et Administration"
          className="min-w-0 flex-1 [&_[role=tab]]:min-h-11 sm:[&_[role=tab]]:min-h-9"
        />

        <Button
          variant="ghost"
          onClick={() => void loadAll()}
          disabled={loading}
          icon={
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
          }
          className="min-h-11 sm:min-h-9"
        >
          Actualiser
        </Button>
      </div>

      {/* TAB 1: TEAM DIRECTORY */}
      {activeTab === "team" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Input
              type="text"
              aria-label="Rechercher un membre"
              value={searchTeam}
              onChange={(e) => setSearchTeam(e.target.value)}
              placeholder="Rechercher un membre (nom, email, poste)..."
              leftIcon={<Search className="h-3.5 w-3.5" />}
              containerClassName="w-full sm:w-72"
              className="min-h-11 text-xs sm:min-h-10"
            />

            {!canEditRoles && currentUser && (
              <p className="text-xs text-[var(--go-muted)]">
                Seuls les administrateurs peuvent promouvoir ou rétrograder un
                membre.
              </p>
            )}
          </div>

          {loading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : filteredUsers.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="Aucun utilisateur trouvé"
              description="Créez un premier profil depuis la page Mon profil pour apparaître dans l'annuaire."
              action={
                <Link
                  href="/profile"
                  className="go-btn-primary inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-xs font-semibold sm:min-h-9"
                >
                  Aller sur Mon profil
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredUsers.map((u) => {
                const isSelf = currentUser?.id === u.id;
                const role = normalizeUserRole(u.role);
                const meta = USER_ROLE_META[role];
                return (
                  <Card
                    key={u.id}
                    data-testid={`team-member-${u.email}`}
                    className={`flex flex-col justify-between transition-all ${
                      isSelf
                        ? "border-[var(--go-primary)]/40 bg-[var(--go-primary-container)]/35"
                        : ""
                    }`}
                  >
                    <div>
                      <div className="flex items-start gap-3">
                        <AvatarDisplay
                          avatarId={u.avatarId}
                          avatarBg={u.avatarBg}
                          size="lg"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="truncate text-sm font-bold text-[var(--go-text)]">
                              {u.name}
                            </h3>
                            {isSelf && <Badge tone="primary">Vous</Badge>}
                          </div>
                          {u.jobTitle && (
                            <p className="truncate text-xs font-medium text-[var(--go-primary)]">
                              {u.jobTitle}
                            </p>
                          )}
                          <p className="mt-0.5 truncate text-[11px] text-[var(--go-muted)]">
                            {u.email}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <Badge
                          tone={roleBadgeTone(role)}
                          icon={
                            role === "ADMIN" ? (
                              <Crown className="h-3 w-3" aria-hidden="true" />
                            ) : undefined
                          }
                        >
                          {meta.shortLabel}
                        </Badge>
                        <span className="font-mono tabular-nums text-[var(--go-muted)]">
                          {u.ownedProjectsCount} actif
                          {u.ownedProjectsCount > 1 ? "s" : ""} ·{" "}
                          {u.sharedProjectsCount} partagé
                          {u.sharedProjectsCount > 1 ? "s" : ""}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--go-border)] pt-3 text-[11px] text-[var(--go-muted)]">
                      <span>Inscrit le {formatDateFr(u.createdAt)}</span>
                      {canEditRoles && (
                        <Select
                          aria-label={`Rôle de ${u.name}`}
                          disabled={updatingRoleId === u.id}
                          value={role}
                          onChange={(e) =>
                            void handleRoleChange(u, e.target.value as UserRole)
                          }
                          options={USER_ROLES.map((r) => ({
                            value: r,
                            label: USER_ROLE_META[r].label,
                          }))}
                          containerClassName="min-w-[160px]"
                          className="min-h-11 py-1 text-xs font-semibold sm:min-h-9"
                        />
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Role System & Accounting Mail Rules Card */}
          <Card
            variant="default"
            className="border-indigo-500/25 bg-[var(--go-primary-container)]/40"
          >
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--go-primary)]"
                aria-hidden="true"
              />
              <div className="space-y-1.5 text-xs text-[var(--go-text-secondary)]">
                <p className="font-semibold text-[var(--go-text)]">
                  Rôles équipe &amp; règles automatiques des mails comptabilité
                </p>
                <ul className="list-disc space-y-1 pl-4">
                  <li>
                    <strong>Destinataire compta obligatoire</strong> :{" "}
                    <code className="font-mono text-[11px]">
                      {MANDATORY_ACCOUNTING_TO}
                    </code>
                  </li>
                  <li>
                    <strong>CC compta obligatoires</strong> :{" "}
                    <code className="font-mono text-[11px]">
                      {MANDATORY_ACCOUNTING_CC.join(", ")}
                    </code>
                  </li>
                  <li>
                    <strong>Rôle Service Comptable</strong> : ajouté
                    automatiquement en CC sur tous les brouillons de factures
                    (Draft-First).
                  </li>
                  <li>
                    <strong>Rôle Chef de projet / Collaborateurs projet</strong>{" "}
                    : tous les collaborateurs rattachés au(x) projet(s) d&apos;une
                    facture sont ajoutés automatiquement en CC.
                  </li>
                  <li>
                    <strong>Rôle Administrateur</strong> : vue portefeuille
                    globale, gestion des rôles, centre de backups hebdomadaires
                    et journal d&apos;audit.
                  </li>
                </ul>
              </div>
            </div>
          </Card>
        </section>
      )}

      {/* TAB 2: WEEKLY BACKUPS (ADMIN) */}
      {activeTab === "backups" && isAdmin && (
        <section className="space-y-4">
          <Card className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[var(--go-text)]">
                  Sauvegarde hebdomadaire automatique active
                </h2>
                <p className="mt-0.5 text-xs text-[var(--go-muted)]">
                  Planification Vercel Schedule :{" "}
                  <strong className="text-[var(--go-text)]">
                    {scheduleLabel}
                  </strong>{" "}
                  · Conserve automatiquement les 26 derniers snapshots (6 mois
                  d&apos;historique) sans aucun secret ni token.
                </p>
              </div>
            </div>

            <Button
              variant="primary"
              loading={runningBackup}
              onClick={() => void handleRunManualBackup()}
              data-testid="run-manual-backup-btn"
              icon={<DatabaseBackup className="h-4 w-4" />}
              className="min-h-11 w-full sm:min-h-9 sm:w-auto"
            >
              {runningBackup
                ? "Sauvegarde en cours..."
                : "Lancer un backup maintenant"}
            </Button>
          </Card>

          <Card padding="none" className="overflow-hidden">
            {backups.length === 0 ? (
              <EmptyState
                compact
                icon={<DatabaseBackup className="h-5 w-5" />}
                title="Aucun snapshot enregistré pour l'instant"
                description="Cliquez sur « Lancer un backup maintenant » pour créer votre premier backup JSON."
                className="border-0 bg-transparent"
              />
            ) : (
              <>
                {/* Mobile stacked cards (< md) */}
                <div className="divide-y divide-[var(--go-border)] md:hidden">
                  {backups.map((b) => {
                    const isScheduled =
                      b.trigger === "WEEKLY_SCHEDULE" ||
                      b.trigger === "SCHEDULED_WEEKLY";
                    return (
                      <div key={b.id} className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-xs font-semibold tabular-nums text-[var(--go-text)]">
                            {formatDateTimeFr(b.createdAt)}
                          </span>
                          <Badge tone={isScheduled ? "success" : "primary"}>
                            {isScheduled
                              ? "Auto hebdo"
                              : `Manuel (${b.createdBy ?? "admin"})`}
                          </Badge>
                        </div>
                        <p className="font-mono text-xs tabular-nums text-[var(--go-text-secondary)]">
                          {b.projectsCount} projet(s) · {b.usersCount} membre(s)
                          · {b.quotesCount} devis · {b.invoicesCount} facture(s)
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="font-mono text-xs tabular-nums text-[var(--go-muted)]">
                            {formatBytes(b.sizeBytes)}
                          </span>
                          <a
                            href={`/api/admin/backups/${b.id}`}
                            className="go-tactile inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-2 text-xs font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)]"
                          >
                            <Download
                              className="h-3.5 w-3.5 text-[var(--go-primary)]"
                              aria-hidden="true"
                            />
                            Télécharger JSON
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop table (md+) */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--go-border)] bg-[var(--go-surface-subtle)] text-[11px] font-semibold text-[var(--go-muted)]">
                        <th className="px-4 py-3">Date</th>
                        <th className="px-3 py-3">Origine</th>
                        <th className="px-3 py-3">Contenu sauvegardé</th>
                        <th className="px-3 py-3">Taille</th>
                        <th className="px-4 py-3 text-right">Export</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--go-border)]">
                      {backups.map((b) => {
                        const isScheduled =
                          b.trigger === "WEEKLY_SCHEDULE" ||
                          b.trigger === "SCHEDULED_WEEKLY";
                        return (
                          <tr
                            key={b.id}
                            className="hover:bg-[var(--go-surface-subtle)]/60"
                          >
                            <td className="px-4 py-3 font-mono font-medium tabular-nums text-[var(--go-text)]">
                              {formatDateTimeFr(b.createdAt)}
                            </td>
                            <td className="px-3 py-3">
                              <Badge tone={isScheduled ? "success" : "primary"}>
                                {isScheduled
                                  ? "Auto hebdo"
                                  : `Manuel (${b.createdBy ?? "admin"})`}
                              </Badge>
                            </td>
                            <td className="px-3 py-3 font-mono tabular-nums text-[var(--go-text-secondary)]">
                              {b.projectsCount} projet(s) · {b.usersCount}{" "}
                              membre(s) · {b.quotesCount} devis ·{" "}
                              {b.invoicesCount} facture(s)
                            </td>
                            <td className="px-3 py-3 font-mono tabular-nums text-[var(--go-muted)]">
                              {formatBytes(b.sizeBytes)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <a
                                href={`/api/admin/backups/${b.id}`}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--go-text)] hover:bg-[var(--go-surface-subtle)]"
                              >
                                <Download
                                  className="h-3.5 w-3.5 text-[var(--go-primary)]"
                                  aria-hidden="true"
                                />
                                Télécharger JSON
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        </section>
      )}

      {/* TAB 3: AUDIT LOG (ADMIN) */}
      {activeTab === "audit" && isAdmin && (
        <section className="space-y-4">
          <Input
            type="text"
            aria-label="Filtrer le journal d'audit"
            value={searchAudit}
            onChange={(e) => setSearchAudit(e.target.value)}
            placeholder="Filtrer par action, acteur ou CP..."
            leftIcon={<Search className="h-3.5 w-3.5" />}
            containerClassName="w-full sm:w-80"
            className="min-h-11 text-xs sm:min-h-10"
          />

          <Card padding="none" className="overflow-hidden">
            {filteredLogs.length === 0 ? (
              <EmptyState
                compact
                icon={<History className="h-5 w-5" />}
                title="Aucune entrée dans le journal d'audit"
                description="Les actions sensibles et modifications apparaîtront ici."
                className="border-0 bg-transparent"
              />
            ) : (
              <>
                {/* Mobile stacked cards (< md) */}
                <div className="divide-y divide-[var(--go-border)] md:hidden">
                  {filteredLogs.map((log) => (
                    <div key={log.id} className="space-y-2 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone="neutral" title={log.action}>
                          {formatAuditActionFr(log.action)}
                        </Badge>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                          {formatDateTimeFr(log.createdAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--go-text)]">
                          {log.actor}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--go-muted)]">
                          {log.project
                            ? `CP ${log.project.codeProjet} · ${log.project.client}`
                            : "Global"}
                        </span>
                      </div>
                      <p className="text-xs break-words text-[var(--go-text-secondary)]">
                        {formatAuditDetailsFr(log.action, log.detailsJson)}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Desktop table (md+) */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--go-border)] bg-[var(--go-surface-subtle)] text-[11px] font-semibold text-[var(--go-muted)]">
                        <th className="px-4 py-3">Date</th>
                        <th className="px-3 py-3">Action</th>
                        <th className="px-3 py-3">Acteur</th>
                        <th className="px-3 py-3">Projet</th>
                        <th className="px-4 py-3">Détails</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--go-border)]">
                      {filteredLogs.map((log) => (
                        <tr
                          key={log.id}
                          className="hover:bg-[var(--go-surface-subtle)]/60"
                        >
                          <td className="px-4 py-2.5 font-mono whitespace-nowrap tabular-nums text-[var(--go-muted)]">
                            {formatDateTimeFr(log.createdAt)}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge tone="neutral" title={log.action}>
                              {formatAuditActionFr(log.action)}
                            </Badge>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[var(--go-text)]">
                            {log.actor}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--go-text-secondary)]">
                            {log.project
                              ? `CP ${log.project.codeProjet} · ${log.project.client}`
                              : "Global"}
                          </td>
                          <td className="max-w-md truncate px-4 py-2.5 text-xs text-[var(--go-text-secondary)]">
                            {formatAuditDetailsFr(log.action, log.detailsJson)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        </section>
      )}

      {/* TAB 4: WORKLOAD (Direction) */}
      {activeTab === "workload" && (
        <Card as="section" padding="none" className="overflow-hidden">
          <div className="border-b border-[var(--go-border)] px-5 py-4">
            <h2 className="text-sm font-bold text-[var(--go-text)]">
              Charge par chef de projet &amp; collaborateur
            </h2>
            <p className="mt-0.5 text-xs text-[var(--go-muted)]">
              Projets actifs en responsabilité, tâches ouvertes, retards et CA
              vendu piloté.
            </p>
          </div>
          {workload.length === 0 ? (
            <EmptyState
              compact
              icon={<BarChart3 className="h-5 w-5" />}
              title="Aucune donnée de charge pour le moment"
              className="border-0 bg-transparent"
            />
          ) : (
            <>
              {/* Mobile stacked cards (< md) */}
              <div className="divide-y divide-[var(--go-border)] md:hidden">
                {workload.map((row) => (
                  <div key={row.user.id} className="space-y-3 p-4">
                    <div className="flex items-center gap-2.5">
                      <AvatarDisplay
                        avatarId={row.user.avatarId}
                        avatarBg={row.user.avatarBg}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--go-text)]">
                          {row.user.name}
                        </p>
                        <p className="truncate text-[11px] text-[var(--go-muted)]">
                          {row.user.email}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--go-surface-subtle)] p-3 text-xs">
                      <div>
                        <p className="text-[11px] text-[var(--go-muted)]">
                          Projets actifs
                        </p>
                        <p className="mt-0.5 font-mono font-bold tabular-nums text-[var(--go-text)]">
                          {row.totalActiveProjects}{" "}
                          <span className="font-sans text-[11px] font-normal text-[var(--go-muted)]">
                            ({row.ownedProjectsCount} lead)
                          </span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[var(--go-muted)]">
                          CA Vendu piloté
                        </p>
                        <p className="mt-0.5 font-mono font-bold tabular-nums text-[var(--go-text)]">
                          {row.managedSoldHt.toLocaleString("fr-FR")} €
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[var(--go-muted)]">
                          Tâches ouvertes
                        </p>
                        <p className="mt-0.5 font-mono font-semibold tabular-nums text-[var(--go-primary)]">
                          {row.openTasksCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[var(--go-muted)]">
                          Retards
                        </p>
                        <div className="mt-0.5">
                          <Badge
                            tone={row.lateTasksCount > 0 ? "danger" : "success"}
                            className="font-mono tabular-nums"
                          >
                            {row.lateTasksCount}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--go-border)] bg-[var(--go-surface-subtle)] text-[11px] font-semibold text-[var(--go-muted)]">
                      <th className="px-5 py-3">Collaborateur</th>
                      <th className="px-3 py-3 text-right">Projets actifs</th>
                      <th className="px-3 py-3 text-right">Tâches ouvertes</th>
                      <th className="px-3 py-3 text-right">Retards</th>
                      <th className="px-5 py-3 text-right">CA Vendu piloté</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--go-border)]">
                    {workload.map((row) => (
                      <tr
                        key={row.user.id}
                        className="hover:bg-[var(--go-surface-subtle)]/60"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <AvatarDisplay
                              avatarId={row.user.avatarId}
                              avatarBg={row.user.avatarBg}
                              size="sm"
                            />
                            <div>
                              <p className="font-semibold text-[var(--go-text)]">
                                {row.user.name}
                              </p>
                              <p className="text-[11px] text-[var(--go-muted)]">
                                {row.user.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <span className="font-mono font-bold tabular-nums text-[var(--go-text)]">
                            {row.totalActiveProjects}
                          </span>{" "}
                          <span className="text-[11px] text-[var(--go-muted)]">
                            (<span className="font-mono tabular-nums">{row.ownedProjectsCount}</span> lead)
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[var(--go-primary)]">
                          {row.openTasksCount}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <Badge
                            tone={row.lateTasksCount > 0 ? "danger" : "success"}
                            className="font-mono tabular-nums"
                          >
                            {row.lateTasksCount}
                          </Badge>
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-[var(--go-text)]">
                          {row.managedSoldHt.toLocaleString("fr-FR")} €
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      )}

      {/* TAB 5: URSSAF VENDORS VAULT */}
      {activeTab === "vendors" && (
        <Card as="section" padding="none" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--go-border)] px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-[var(--go-text)]">
                Coffre Prestataires — Attestations de vigilance URSSAF (6 mois)
              </h2>
              <p className="mt-0.5 text-xs text-[var(--go-muted)]">
                Lorsqu&apos;un prestataire possède une attestation valide (&lt; 6
                mois), elle est ré-attachée automatiquement sur ses nouvelles
                factures &gt; 3 000 € HT.
              </p>
            </div>
            <Link
              href="/directory"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--go-primary-container)] px-3 py-1.5 text-xs font-semibold text-[var(--go-primary-on-container)] hover:opacity-90"
            >
              Ouvrir l&apos;Annuaire complet (Influs · UEFN · Prestas) →
            </Link>
          </div>
          {vendors.length === 0 ? (
            <EmptyState
              compact
              icon={<FileCheck2 className="h-5 w-5" />}
              title="Aucune attestation URSSAF enregistrée"
              description="Elles s'ajoutent automatiquement lors de la vérification des factures > 3 000 € HT."
              className="border-0 bg-transparent"
            />
          ) : (
            <>
              {/* Mobile stacked cards (< md) */}
              <div className="divide-y divide-[var(--go-border)] md:hidden">
                {vendors.map((v) => {
                  const tone: BadgeTone =
                    v.vigilanceStatus === "VALID"
                      ? "success"
                      : v.vigilanceStatus === "EXPIRING_SOON"
                        ? "warning"
                        : "danger";
                  const label =
                    v.vigilanceStatus === "VALID"
                      ? "Valide (auto-attachée)"
                      : v.vigilanceStatus === "EXPIRING_SOON"
                        ? "Expire bientôt (< 30j)"
                        : v.vigilanceStatus === "EXPIRED"
                          ? "Expirée — à renouveler"
                          : "Manquante";
                  return (
                    <div key={v.id} className="space-y-2.5 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-[var(--go-text)]">
                          {v.name}
                        </p>
                        <Badge tone={tone}>{label}</Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono tabular-nums text-[var(--go-muted)]">
                          Valide jusqu&apos;au :{" "}
                          {v.vigilanceValidUntil
                            ? formatDateFr(v.vigilanceValidUntil)
                            : "—"}
                        </span>
                        {v.vigilanceDriveFileId &&
                        !v.vigilanceDriveFileId.startsWith("MANUAL") ? (
                          <a
                            href={`https://drive.google.com/file/d/${v.vigilanceDriveFileId}/view`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-2 text-xs font-semibold text-[var(--go-primary)] hover:bg-[var(--go-surface-subtle)]"
                          >
                            Ouvrir Drive
                            <ExternalLink
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </a>
                        ) : (
                          <span className="text-xs text-[var(--go-muted)]">
                            {v.vigilanceFilename ?? "Confirmée"}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--go-border)] bg-[var(--go-surface-subtle)] text-[11px] font-semibold text-[var(--go-muted)]">
                      <th className="px-5 py-3">Prestataire</th>
                      <th className="px-3 py-3">Statut URSSAF</th>
                      <th className="px-3 py-3">Valide jusqu&apos;au</th>
                      <th className="px-5 py-3 text-right">Document Drive</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--go-border)]">
                    {vendors.map((v) => {
                      const tone: BadgeTone =
                        v.vigilanceStatus === "VALID"
                          ? "success"
                          : v.vigilanceStatus === "EXPIRING_SOON"
                            ? "warning"
                            : "danger";
                      const label =
                        v.vigilanceStatus === "VALID"
                          ? "Valide (auto-attachée)"
                          : v.vigilanceStatus === "EXPIRING_SOON"
                            ? "Expire bientôt (< 30j)"
                            : v.vigilanceStatus === "EXPIRED"
                              ? "Expirée — à renouveler"
                              : "Manquante";
                      return (
                        <tr
                          key={v.id}
                          className="hover:bg-[var(--go-surface-subtle)]/60"
                        >
                          <td className="px-5 py-3 font-semibold text-[var(--go-text)]">
                            {v.name}
                          </td>
                          <td className="px-3 py-3">
                            <Badge tone={tone}>{label}</Badge>
                          </td>
                          <td className="px-3 py-3 font-mono tabular-nums text-[var(--go-text-secondary)]">
                            {v.vigilanceValidUntil
                              ? formatDateFr(v.vigilanceValidUntil)
                              : "—"}
                          </td>
                          <td className="px-5 py-3 text-right">
                            {v.vigilanceDriveFileId &&
                            !v.vigilanceDriveFileId.startsWith("MANUAL") ? (
                              <a
                                href={`https://drive.google.com/file/d/${v.vigilanceDriveFileId}/view`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[var(--go-primary)] hover:underline"
                              >
                                Ouvrir Drive
                                <ExternalLink
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              </a>
                            ) : (
                              <span className="text-[var(--go-muted)]">
                                {v.vigilanceFilename ?? "Confirmée"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      )}
    </div>
  );
}
