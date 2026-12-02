"use client";

import {
  ArrowRight,
  Check,
  Dices,
  FileSpreadsheet,
  GanttChartSquare,
  LogIn,
  LogOut,
  Presentation,
  Save,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AvatarDisplay } from "@/components/AvatarDisplay";
import { useShell } from "@/components/ShellContext";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  SkeletonCard,
} from "@/components/ui";
import {
  AVATAR_BG_OPTIONS,
  AVATAR_OPTIONS,
  DEFAULT_AVATAR_BG,
  DEFAULT_AVATAR_ID,
  getAvatarMeta,
  getRandomAvatar,
} from "@/lib/avatars";
import { showToast } from "@/lib/toast";

interface UserProfile {
  id: string;
  email: string;
  name: string;
  jobTitle: string | null;
  role: string;
  avatarId: string;
  avatarBg: string;
}

const TEMPLATE_QUICK_LINKS = [
  {
    href: "/budget?tab=template",
    title: "Modèles Budget (0 €)",
    desc: "Éditer les postes vierges par catégorie (Jeu, YouTube, Événement, Sponsor).",
    icon: FileSpreadsheet,
  },
  {
    href: "/retroplanning?tab=template",
    title: "Modèle Rétroplanning",
    desc: "Configurer les tâches et jalons récurrents sans dates.",
    icon: GanttChartSquare,
  },
  {
    href: "/weeklys?tab=template",
    title: "Modèle Weekly Client",
    desc: "Personnaliser les prochaines étapes types Client / Agence.",
    icon: Presentation,
  },
] as const;

export default function ProfilePage() {
  const { refreshShell } = useShell();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [oauthOnly, setOauthOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  // Sign-in form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginName, setLoginName] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  // Profile editor
  const [name, setName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [avatarId, setAvatarId] = useState(DEFAULT_AVATAR_ID);
  const [avatarBg, setAvatarBg] = useState(DEFAULT_AVATAR_BG);
  const [savingProfile, setSavingProfile] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const sessionRes = await fetch("/api/auth/session", { cache: "no-store" });
      if (sessionRes.ok) {
        const sJson = (await sessionRes.json()) as {
          user: UserProfile | null;
          users: UserProfile[];
          oauthConfigured?: boolean;
          authRequired?: boolean;
        };
        setUser(sJson.user);
        setUsers(sJson.users ?? []);
        setOauthOnly(Boolean(sJson.authRequired && sJson.oauthConfigured));
        if (sJson.user) {
          setName(sJson.user.name);
          setJobTitle(sJson.user.jobTitle ?? "");
          setAvatarId(sJson.user.avatarId);
          setAvatarBg(sJson.user.avatarBg);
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

  async function handleSignIn(emailValue: string, nameValue?: string) {
    if (!emailValue.trim()) return;
    setSigningIn(true);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailValue.trim(),
          name: nameValue?.trim() || undefined,
        }),
      });
      if (res.ok) {
        setLoginEmail("");
        setLoginName("");
        showToast("Session utilisateur activée !");
        await loadAll();
        await refreshShell();
        window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      } else {
        const err = (await res.json()) as { error?: string };
        showToast(err.error ?? "Connexion impossible.", "error");
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/session", { method: "DELETE" });
    showToast("Déconnecté.", "info");
    await loadAll();
    await refreshShell();
    window.dispatchEvent(new CustomEvent("go:shell-refresh"));
  }

  async function handleGoogleLogin() {
    const res = await fetch("/api/auth/google/start?mode=json");
    const json = (await res.json()) as { authUrl?: string; error?: string };
    if (res.ok && json.authUrl) {
      window.location.href = json.authUrl;
    } else {
      showToast(
        json.error ??
          "Configurez Google OAuth dans Paramètres ou utilisez la connexion par email ci-dessous.",
        "error"
      );
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          jobTitle: jobTitle.trim() || null,
          avatarId,
          avatarBg,
        }),
      });
      if (res.ok) {
        showToast("Profil & avatar enregistrés !");
        await loadAll();
        await refreshShell();
        window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      } else {
        const err = (await res.json()) as { error?: string };
        showToast(err.error ?? "Erreur lors de l'enregistrement.", "error");
      }
    } finally {
      setSavingProfile(false);
    }
  }

  const currentAvatarMeta = getAvatarMeta(avatarId);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
            Mon profil &amp; Avatar
          </h1>
          <p className="mt-1 text-sm text-[var(--go-muted)]">
            Personnalisez votre compagnon d&apos;avatar et gérez votre session
            Google Workspace.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <SkeletonCard className="h-96 lg:col-span-8" />
          <SkeletonCard className="h-96 lg:col-span-4" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* LEFT: Avatar Customizer & Info */}
          <div className="space-y-6 lg:col-span-8">
            {user ? (
              <Card as="section" padding="lg">
                <form
                  onSubmit={(e) => void handleSaveProfile(e)}
                  className="space-y-6"
                >
                  {/* Live Avatar Preview Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-4">
                    <div className="flex min-w-0 items-center gap-4">
                      <AvatarDisplay
                        avatarId={avatarId}
                        avatarBg={avatarBg}
                        size="xl"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-base font-bold text-[var(--go-text)]">
                          {name || user.name}
                        </p>
                        <p className="truncate text-xs text-[var(--go-muted)]">
                          {user.email}
                        </p>
                        <div className="mt-1.5">
                          <Badge tone="neutral">
                            <span className="font-semibold text-[var(--go-text)]">
                              {currentAvatarMeta.label}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{currentAvatarMeta.vibe}</span>
                          </Badge>
                        </div>
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      onClick={() => {
                        const pick = getRandomAvatar();
                        setAvatarId(pick.avatarId);
                        setAvatarBg(pick.avatarBg);
                      }}
                      icon={
                        <Dices className="h-4 w-4 text-[var(--go-primary)]" />
                      }
                      className="min-h-11 sm:min-h-9"
                    >
                      Aléatoire
                    </Button>
                  </div>

                  {/* Name & Job Title */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      type="text"
                      required
                      label="Nom d'affichage"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="min-h-11 sm:min-h-10"
                    />
                    <Input
                      type="text"
                      label="Poste / Rôle équipe"
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder="ex : Chef de projet, Producteur..."
                      className="min-h-11 sm:min-h-10"
                    />
                  </div>

                  {/* Avatar Icon Picker */}
                  <div>
                    <p className="mb-2 text-xs font-semibold text-[var(--go-text-secondary)]">
                      Choisissez votre compagnon d&apos;avatar
                    </p>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {AVATAR_OPTIONS.map((opt) => {
                        const selected = avatarId === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAvatarId(opt.id)}
                            data-testid={`avatar-opt-${opt.id}`}
                            aria-pressed={selected}
                            className={`go-tactile group relative flex min-h-11 flex-col items-center gap-1.5 rounded-2xl border p-3 text-center transition-all ${
                              selected
                                ? "border-[var(--go-primary)] bg-[var(--go-primary-container)] ring-2 ring-[var(--go-primary)]/20"
                                : "border-[var(--go-border)] bg-[var(--go-surface)] hover:border-[var(--go-primary)]/50 hover:bg-[var(--go-surface-subtle)]"
                            }`}
                          >
                            {selected && (
                              <span
                                aria-hidden="true"
                                className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--go-primary-solid)] text-white"
                              >
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                            <AvatarDisplay
                              avatarId={opt.id}
                              avatarBg={avatarBg}
                              size="lg"
                            />
                            <span
                              className={`text-[11px] font-semibold ${
                                selected
                                  ? "text-[var(--go-primary-on-container)]"
                                  : "text-[var(--go-text)]"
                              }`}
                            >
                              {opt.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Background Color Picker */}
                  <div>
                    <p className="mb-2 text-xs font-semibold text-[var(--go-text-secondary)]">
                      Couleur de fond
                    </p>
                    <div className="flex flex-wrap gap-2.5">
                      {AVATAR_BG_OPTIONS.map((bg) => {
                        const active =
                          avatarBg.toLowerCase() === bg.hex.toLowerCase();
                        return (
                          <button
                            key={bg.id}
                            type="button"
                            onClick={() => setAvatarBg(bg.hex)}
                            aria-label={`Couleur de fond : ${bg.label}`}
                            aria-pressed={active}
                            title={bg.label}
                            style={{ backgroundColor: bg.hex }}
                            className={`go-tactile flex h-11 w-11 items-center justify-center rounded-full border-2 transition-transform hover:scale-105 sm:h-9 sm:w-9 ${
                              active
                                ? "scale-105 border-[var(--go-primary)] ring-2 ring-[var(--go-primary)]/30"
                                : "border-[var(--go-surface)] shadow-2xs ring-1 ring-[var(--go-border-strong)]"
                            }`}
                          >
                            {active && (
                              <Check
                                className="h-4 w-4 text-[#09090B]"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 border-t border-[var(--go-border)] pt-4">
                    <Button
                      type="submit"
                      variant="primary"
                      loading={savingProfile}
                      data-testid="save-profile-btn"
                      icon={<Save className="h-4 w-4" />}
                      className="min-h-11 w-full sm:min-h-9 sm:w-auto"
                    >
                      {savingProfile
                        ? "Enregistrement..."
                        : "Enregistrer mon profil"}
                    </Button>
                  </div>
                </form>
              </Card>
            ) : (
              <Card
                as="section"
                variant="outlined"
                padding="lg"
                className="border-dashed text-center"
              >
                <div className="mx-auto flex justify-center gap-2">
                  <AvatarDisplay
                    avatarId="gamer-cat"
                    avatarBg="#FDE68A"
                    size="lg"
                  />
                  <AvatarDisplay
                    avatarId="happy-axolotl"
                    avatarBg="#FBCFE8"
                    size="lg"
                  />
                  <AvatarDisplay
                    avatarId="cozy-capybara"
                    avatarBg="#A7F3D0"
                    size="lg"
                  />
                </div>
                <h2 className="mt-4 text-base font-bold text-[var(--go-text)]">
                  Connectez-vous pour créer vos projets privés et personnaliser
                  votre avatar
                </h2>
                <p className="mx-auto mt-1 max-w-md text-xs text-[var(--go-muted)]">
                  Chaque utilisateur voit uniquement les projets qu&apos;il crée
                  et ceux qui lui sont partagés (en Vue seule ou Vue &amp;
                  Gestion).
                </p>
              </Card>
            )}
          </div>

          {/* RIGHT: Session & Quick Switcher */}
          <aside className="space-y-5 lg:col-span-4">
            <Card as="section">
              <CardHeader
                title="Connexion & Session"
                subtitle="Connectez-vous avec Google ou via votre email professionnel."
              />
              <CardBody>
                <Button
                  variant="primary"
                  onClick={() => void handleGoogleLogin()}
                  icon={<ShieldCheck className="h-4 w-4" />}
                  className="min-h-11 w-full sm:min-h-9"
                >
                  Se connecter avec Google Workspace
                </Button>

                {!oauthOnly && (
                  <>
                    <div className="my-4 flex items-center gap-2 text-[11px] text-[var(--go-muted)]">
                      <span className="h-px flex-1 bg-[var(--go-border)]" />
                      ou profil local (dev)
                      <span className="h-px flex-1 bg-[var(--go-border)]" />
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSignIn(loginEmail, loginName);
                      }}
                      className="space-y-2.5"
                    >
                      <Input
                        type="email"
                        required
                        aria-label="Email professionnel"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="prenom@gamersorigin.com ou @lintrus.fr"
                        className="min-h-11 text-xs sm:min-h-10"
                      />
                      <Input
                        type="text"
                        aria-label="Votre nom"
                        value={loginName}
                        onChange={(e) => setLoginName(e.target.value)}
                        placeholder="Votre nom (optionnel)"
                        className="min-h-11 text-xs sm:min-h-10"
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        loading={signingIn}
                        data-testid="email-signin-btn"
                        icon={<LogIn className="h-3.5 w-3.5" />}
                        className="min-h-11 w-full sm:min-h-9"
                      >
                        {signingIn
                          ? "Connexion..."
                          : "Se connecter / Créer profil"}
                      </Button>
                    </form>
                  </>
                )}

                {user && (
                  <Button
                    variant="secondary"
                    onClick={() => void handleSignOut()}
                    icon={
                      <LogOut className="h-3.5 w-3.5 text-[var(--go-danger)]" />
                    }
                    className="mt-3 min-h-11 w-full text-[var(--go-danger)] sm:min-h-9"
                  >
                    Se déconnecter
                  </Button>
                )}
              </CardBody>
            </Card>

            {/* Quick Switcher for existing profiles (dev / non-OAuth only) */}
            {!oauthOnly && users.length > 0 && (
              <Card as="section">
                <h3 className="text-xs font-bold tracking-wider text-[var(--go-muted)] uppercase">
                  Profils de l&apos;équipe (
                  <span className="font-mono tabular-nums">{users.length}</span>
                  )
                </h3>
                <div className="mt-3 space-y-2">
                  {users.map((u) => {
                    const isMe = user?.id === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        disabled={isMe || signingIn}
                        onClick={() => void handleSignIn(u.email, u.name)}
                        className={`go-tactile flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                          isMe
                            ? "border-emerald-600/25 bg-[var(--go-success-container)]"
                            : "border-[var(--go-border)] bg-[var(--go-surface)] hover:bg-[var(--go-surface-subtle)]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <AvatarDisplay
                            avatarId={u.avatarId}
                            avatarBg={u.avatarBg}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[var(--go-text)]">
                              {u.name}
                            </p>
                            <p className="truncate text-[11px] text-[var(--go-muted)]">
                              {u.email}
                            </p>
                          </div>
                        </div>
                        {isMe ? (
                          <UserCheck
                            className="h-4 w-4 shrink-0 text-[var(--go-success)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <span className="shrink-0 text-[11px] font-semibold text-[var(--go-primary)]">
                            Basculer
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Inline Templates Quick Links Card (--go-* compliant, zero legacy dark hex or rose accents) */}
            <Card as="section">
              <div className="flex items-center gap-2">
                <Sparkles
                  className="h-4 w-4 text-[var(--go-primary)]"
                  aria-hidden="true"
                />
                <h2 className="text-sm font-bold text-[var(--go-text)]">
                  Modèles vierges par onglet
                </h2>
              </div>
              <p className="mt-1 text-xs text-[var(--go-muted)]">
                Chaque modèle vierge s&apos;édite et s&apos;applique désormais
                directement depuis son espace dédié :
              </p>

              <div className="mt-3 space-y-2">
                {TEMPLATE_QUICK_LINKS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="go-tactile group flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)]/60 px-3.5 py-2.5 transition-colors hover:border-[var(--go-primary)]/40 hover:bg-[var(--go-primary-container)]/40 sm:min-h-9"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className="h-4 w-4 shrink-0 text-[var(--go-muted)] group-hover:text-[var(--go-primary)]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--go-text)]">
                            {item.title}
                          </p>
                          <p className="truncate text-[11px] text-[var(--go-muted)]">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 text-[var(--go-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--go-primary)]"
                        aria-hidden="true"
                      />
                    </Link>
                  );
                })}
              </div>
            </Card>
          </aside>
        </div>
      )}
    </div>
  );
}
