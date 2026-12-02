"use client";

import {
  Crown,
  Eye,
  Pencil,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AvatarDisplay } from "@/components/AvatarDisplay";
import {
  Badge,
  Button,
  IconButton,
  Input,
  Modal,
  Select,
} from "@/components/ui";
import { showToast } from "@/lib/toast";

interface MemberUser {
  id: string;
  email: string;
  name: string;
  jobTitle: string | null;
  role: string;
  avatarId: string;
  avatarBg: string;
}

interface ProjectMemberRow {
  id: string;
  userId: string;
  role: "VIEWER" | "EDITOR" | string;
  createdAt: string;
  user: MemberUser;
}

interface ProjectShareModalProps {
  projectId: string;
  projectLabel: string;
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

export function ProjectShareModal({
  projectId,
  projectLabel,
  open,
  onClose,
  onChanged,
}: ProjectShareModalProps) {
  const [loading, setLoading] = useState(true);
  const [owner, setOwner] = useState<MemberUser | null>(null);
  const [members, setMembers] = useState<ProjectMemberRow[]>([]);
  const [teamUsers, setTeamUsers] = useState<MemberUser[]>([]);
  const [canManage, setCanManage] = useState(true);

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"VIEWER" | "EDITOR">("EDITOR");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/members`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        owner?: MemberUser | null;
        members?: ProjectMemberRow[];
        teamUsers?: MemberUser[];
        access?: { canManageMembers?: boolean };
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? "Impossible de charger les accès du projet.");
        return;
      }
      setOwner(json.owner ?? null);
      setMembers(json.members ?? []);
      setTeamUsers(json.teamUsers ?? []);
      setCanManage(json.access?.canManageMembers ?? true);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!open || !projectId) return;
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadMembers();
    };
    void init();
    return () => {
      active = false;
    };
  }, [open, projectId, loadMembers]);

  if (!open) return null;

  async function handleShare(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          name: name.trim() || undefined,
          role,
        }),
      });
      const json = (await res.json()) as {
        owner?: MemberUser | null;
        members?: ProjectMemberRow[];
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? "Impossible de partager le projet.");
        return;
      }
      setOwner(json.owner ?? null);
      setMembers(json.members ?? []);
      setEmail("");
      setName("");
      showToast(
        role === "EDITOR"
          ? "Accès Vue & Gestion partagé !"
          : "Accès Vue uniquement partagé !"
      );
      onChanged?.();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(userId: string, nextRole: "VIEWER" | "EDITOR") {
    const res = await fetch(`/api/projects/${projectId}/members`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role: nextRole }),
    });
    const json = (await res.json()) as {
      members?: ProjectMemberRow[];
      error?: string;
    };
    if (!res.ok) {
      setError(json.error ?? "Impossible de modifier ce rôle.");
      return;
    }
    setMembers(json.members ?? []);
    showToast("Permissions mises à jour.");
    onChanged?.();
  }

  async function handleRemove(userId: string) {
    const res = await fetch(
      `/api/projects/${projectId}/members?userId=${encodeURIComponent(userId)}`,
      { method: "DELETE" }
    );
    const json = (await res.json()) as {
      members?: ProjectMemberRow[];
      error?: string;
    };
    if (!res.ok) {
      setError(json.error ?? "Impossible de retirer cet accès.");
      return;
    }
    setMembers(json.members ?? []);
    showToast("Accès retiré.", "info");
    onChanged?.();
  }

  const existingIds = new Set<string>([
    ...(owner ? [owner.id] : []),
    ...members.map((m) => m.userId),
  ]);
  const quickSuggestions = teamUsers.filter((u) => !existingIds.has(u.id));

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="share-project-modal-title"
      maxWidthClass="max-w-lg"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]">
              <Users className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="share-project-modal-title"
                className="text-base font-bold text-[var(--go-text)]"
              >
                Partager le projet
              </h2>
              <p className="truncate text-xs text-[var(--go-muted)]">
                {projectLabel}
              </p>
            </div>
          </div>
          <IconButton
            aria-label="Fermer"
            icon={<X className="h-4 w-4" />}
            size="sm"
            className="h-11 w-11 sm:h-8 sm:w-8"
            onClick={onClose}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-600/25 bg-[var(--go-danger-container)] px-3.5 py-2.5 text-xs text-[var(--go-danger-on-container)]"
          >
            {error}
          </div>
        )}

        {canManage && (
          <form onSubmit={(e) => void handleShare(e)} className="mt-4 space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Input
                type="email"
                required
                aria-label="Adresse e-mail"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="prenom@gamersorigin.com ou @lintrus.fr"
                className="min-h-11 text-xs sm:min-h-10"
              />
              <Input
                type="text"
                aria-label="Prénom et nom (optionnel)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Prénom / Nom (optionnel)"
                className="min-h-11 text-xs sm:min-h-10"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Niveau d'accès"
                className="inline-flex rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={role === "VIEWER"}
                  onClick={() => setRole("VIEWER")}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-8 ${
                    role === "VIEWER"
                      ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-2xs ring-1 ring-[var(--go-border)]"
                      : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Vue seule
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={role === "EDITOR"}
                  onClick={() => setRole("EDITOR")}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-8 ${
                    role === "EDITOR"
                      ? "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)] shadow-2xs"
                      : "text-[var(--go-muted)] hover:text-[var(--go-text)]"
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Vue &amp; Gestion
                </button>
              </div>

              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={submitting || !email.trim()}
                icon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                className="min-h-11 sm:min-h-9"
              >
                {submitting ? "Partage..." : "Partager"}
              </Button>
            </div>

            {quickSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-medium text-[var(--go-muted)]">
                  Équipe :
                </span>
                {quickSuggestions.slice(0, 5).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setEmail(u.email);
                      setName(u.name);
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--go-border-strong)] bg-[var(--go-surface-subtle)] py-1 pr-3 pl-1.5 text-[11px] font-medium text-[var(--go-text)] transition-colors hover:border-[var(--go-primary)] hover:bg-[var(--go-primary-container)] sm:min-h-7 sm:py-0.5 sm:pr-2.5 sm:pl-1"
                  >
                    <AvatarDisplay
                      avatarId={u.avatarId}
                      avatarBg={u.avatarBg}
                      size="xs"
                    />
                    {u.name}
                  </button>
                ))}
              </div>
            )}
          </form>
        )}

        {/* Current access list */}
        <div className="mt-5 border-t border-[var(--go-border)] pt-4">
          <h3 className="go-tabular mb-2.5 text-xs font-semibold tabular-nums text-[var(--go-text-secondary)]">
            Personnes ayant accès ({(owner ? 1 : 0) + members.length})
          </h3>

          {loading ? (
            <p className="py-4 text-center text-xs text-[var(--go-muted)]">
              Chargement des membres...
            </p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {owner && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <AvatarDisplay
                      avatarId={owner.avatarId}
                      avatarBg={owner.avatarBg}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--go-text)]">
                        {owner.name}
                      </p>
                      <p className="truncate text-[11px] text-[var(--go-muted)]">
                        {owner.email}
                      </p>
                    </div>
                  </div>
                  <Badge
                    tone="warning"
                    icon={<Crown className="h-3 w-3" aria-hidden="true" />}
                  >
                    Propriétaire
                  </Badge>
                </div>
              )}

              {members.length === 0 ? (
                <p className="py-3 text-center text-xs text-[var(--go-muted)]">
                  Ce projet n&apos;est encore partagé avec personne.
                </p>
              ) : (
                members.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AvatarDisplay
                        avatarId={m.user.avatarId}
                        avatarBg={m.user.avatarBg}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--go-text)]">
                          {m.user.name}
                        </p>
                        <p className="truncate text-[11px] text-[var(--go-muted)]">
                          {m.user.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {canManage ? (
                        <>
                          <Select
                            aria-label={`Rôle de ${m.user.name}`}
                            value={m.role}
                            onChange={(e) =>
                              void handleRoleChange(
                                m.userId,
                                e.target.value as "VIEWER" | "EDITOR"
                              )
                            }
                            options={[
                              { value: "VIEWER", label: "Vue seule" },
                              { value: "EDITOR", label: "Vue & Gestion" },
                            ]}
                            className="min-h-11 text-[11px] font-semibold sm:min-h-8 sm:py-1"
                          />
                          <IconButton
                            aria-label={`Retirer l'accès de ${m.user.name}`}
                            title="Retirer l'accès"
                            variant="ghost"
                            size="sm"
                            className="h-11 w-11 hover:bg-[var(--go-danger-container)] hover:text-[var(--go-danger)] sm:h-8 sm:w-8"
                            icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => void handleRemove(m.userId)}
                          />
                        </>
                      ) : (
                        <Badge tone="neutral">
                          {m.role === "EDITOR" ? "Vue & Gestion" : "Vue seule"}
                        </Badge>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
