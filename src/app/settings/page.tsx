"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  HelpCircle,
  Lock,
  Mail,
  Mic,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useShell } from "@/components/ShellContext";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  IconButton,
  Input,
  SkeletonCard,
} from "@/components/ui";
import { showToast } from "@/lib/toast";

interface SettingsPayload {
  envStatus: {
    googleClientId: {
      configured: boolean;
      source: "db" | "env" | "none";
      masked: string | null;
    };
    googleClientSecret: {
      configured: boolean;
      source: "db" | "env" | "none";
      masked: string | null;
    };
    geminiApiKey: {
      configured: boolean;
      source: "db" | "env" | "none";
      masked: string | null;
    };
  };
  oauth: {
    connected: boolean;
    userEmail: string | null;
    expiresAt: string | null;
    scope: string;
    missingScopes: string[];
  };
  pennylane: {
    pennylaneEmail: string;
    defaultCcEmails: string;
  };
  sandbox?: {
    sandboxMode: boolean;
    sharedDriveId: string;
    apresVenteFolderId: string;
    prodRootFolderId: string;
    prodImmutableIds: string[];
  };
}

interface KrispConfigPayload {
  webhookUrlWithSecret: string;
  stats: {
    totalMeetings: number;
    savedToDriveCount: number;
  };
}

const GOOGLE_SERVICES = [
  { label: "Drive", scope: "https://www.googleapis.com/auth/drive" },
  { label: "Sheets", scope: "https://www.googleapis.com/auth/spreadsheets" },
  { label: "Slides", scope: "https://www.googleapis.com/auth/presentations" },
  {
    label: "Gmail (Draft-First)",
    scope: "https://www.googleapis.com/auth/gmail.compose",
  },
  { label: "Agenda", scope: "https://www.googleapis.com/auth/calendar" },
] as const;

export default function SettingsPage() {
  const {
    status: shellStatus,
    loading: shellLoading,
    refreshShell,
  } = useShell();

  const [data, setData] = useState<SettingsPayload | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);
  const [techKeysOpen, setTechKeysOpen] = useState(false);
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleClientSecret, setGoogleClientSecret] = useState("");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [pennylaneEmail, setPennylaneEmail] = useState("");
  const [defaultCcEmails, setDefaultCcEmails] = useState("");
  const [saving, setSaving] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [oauthStarting, setOauthStarting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [geminiResult, setGeminiResult] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [krispConfig, setKrispConfig] = useState<KrispConfigPayload | null>(
    null
  );
  const [krispLoading, setKrispLoading] = useState(false);
  const [rotatingKrisp, setRotatingKrisp] = useState(false);
  const [confirmRotateKrisp, setConfirmRotateKrisp] = useState(false);

  const isAdmin = shellStatus?.currentUser?.role === "ADMIN";

  const applySettingsPayload = useCallback((payload: SettingsPayload) => {
    setData(payload);
    setPennylaneEmail(payload.pennylane.pennylaneEmail);
    setDefaultCcEmails(payload.pennylane.defaultCcEmails);
    if (
      !(payload.oauth.connected && payload.envStatus.geminiApiKey.configured)
    ) {
      setGuideOpen(true);
      setTechKeysOpen(true);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    setSettingsLoading(true);
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (res.ok) {
        const payload = (await res.json()) as SettingsPayload;
        applySettingsPayload(payload);
      }
    } finally {
      setSettingsLoading(false);
    }
  }, [applySettingsPayload]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadSettings();
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadSettings]);

  // Strictly gate admin-only Krisp webhook endpoint so unauthenticated or non-admin visits never trigger 401/403 console errors.
  useEffect(() => {
    if (shellLoading || !isAdmin) {
      return;
    }
    let active = true;
    const loadKrisp = async () => {
      await Promise.resolve();
      if (!active) return;
      setKrispLoading(true);
      try {
        const krispRes = await fetch("/api/integrations/krisp/config", {
          cache: "no-store",
        });
        if (krispRes.ok && active) {
          setKrispConfig((await krispRes.json()) as KrispConfigPayload);
        }
      } finally {
        if (active) setKrispLoading(false);
      }
    };
    void loadKrisp();
    return () => {
      active = false;
    };
  }, [shellLoading, isAdmin]);

  const activeKrispConfig = isAdmin ? krispConfig : null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(googleClientId.trim() ? { googleClientId } : {}),
          ...(googleClientSecret.trim() ? { googleClientSecret } : {}),
          ...(geminiApiKey.trim() ? { geminiApiKey } : {}),
          pennylaneEmail,
          defaultCcEmails,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Impossible d'enregistrer les paramètres.",
        });
      } else {
        setFeedback({
          type: "success",
          text: "Vos paramètres ont été enregistrés.",
        });
        setGoogleClientId("");
        setGoogleClientSecret("");
        setGeminiApiKey("");
        await loadSettings();
        await refreshShell();
        window.dispatchEvent(new CustomEvent("go:shell-refresh"));
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleTestGemini() {
    setTestingGemini(true);
    setGeminiResult(null);
    try {
      const res = await fetch("/api/settings/test-gemini", { method: "POST" });
      const json = (await res.json()) as {
        latencyMs?: number;
        error?: string;
      };
      if (!res.ok) {
        setGeminiResult({
          type: "error",
          text: json.error ?? "L'assistant IA n'a pas pu répondre.",
        });
      } else {
        setGeminiResult({
          type: "success",
          text: `Assistant IA connecté et opérationnel (${json.latencyMs ?? 0} ms).`,
        });
      }
    } finally {
      setTestingGemini(false);
    }
  }

  async function handleGoogleConnect() {
    setOauthStarting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/google/start?mode=json");
      const json = (await res.json()) as { authUrl?: string; error?: string };
      if (!res.ok || !json.authUrl) {
        setFeedback({
          type: "error",
          text:
            json.error ?? "Renseignez d'abord les clés Google ci-dessous.",
        });
        setTechKeysOpen(true);
        return;
      }
      window.location.href = json.authUrl;
    } finally {
      setOauthStarting(false);
    }
  }

  async function handleRotateKrispSecret() {
    setRotatingKrisp(true);
    try {
      const res = await fetch("/api/integrations/krisp/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate" }),
      });
      if (res.ok) {
        const refreshed = await fetch("/api/integrations/krisp/config", {
          cache: "no-store",
        });
        if (refreshed.ok) {
          setKrispConfig((await refreshed.json()) as KrispConfigPayload);
        }
        setConfirmRotateKrisp(false);
        showToast("Nouvelle clé secrète Krisp générée.");
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(
          err.error ?? "Impossible de réinitialiser la clé Krisp.",
          "error"
        );
      }
    } finally {
      setRotatingKrisp(false);
    }
  }

  const allReady = Boolean(
    data?.oauth.connected && data?.envStatus.geminiApiKey.configured
  );
  const missingScopes = data?.oauth.missingScopes ?? [];
  const prodImmutableIds = data?.sandbox?.prodImmutableIds ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
            Paramètres
          </h1>
          <p className="mt-1 text-sm text-[var(--go-muted)]">
            Connexions Google Workspace, assistant IA et adresses de
            facturation.
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={() => setGuideOpen((v) => !v)}
          icon={<HelpCircle className="h-4 w-4 text-[var(--go-muted)]" />}
          className="min-h-11 sm:min-h-9"
        >
          {guideOpen ? "Masquer l'aide" : "Guide d'installation"}
        </Button>
      </div>

      {/* Collapsible Setup Guide */}
      {guideOpen && (
        <Card
          as="section"
          variant="default"
          className="border-indigo-500/25 bg-[var(--go-primary-container)]/50"
        >
          <CardHeader
            title="Guide de mise en route rapide"
            subtitle="Configuration OAuth Google Workspace (mode Draft-First sans gmail.send) & Gemini"
          />
          <CardBody className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3.5 text-xs text-[var(--go-text-secondary)]">
              <p className="font-semibold text-[var(--go-text)]">
                1. Activer les APIs Google
              </p>
              <p className="mt-1">
                Activez Drive, Docs, Sheets, Slides, Gmail (compose uniquement)
                et Agenda dans Google Cloud Console.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3.5 text-xs text-[var(--go-text-secondary)]">
              <p className="font-semibold text-[var(--go-text)]">
                2. Adresse de retour OAuth
              </p>
              <p className="mt-1">
                Ajoutez{" "}
                <code className="rounded bg-[var(--go-surface-subtle)] px-1 py-0.5 font-mono text-[11px] break-all text-[var(--go-text)]">
                  https://go-project-dashboard.vercel.app/api/auth/google/callback
                </code>{" "}
                (et{" "}
                <code className="rounded bg-[var(--go-surface-subtle)] px-1 py-0.5 font-mono text-[11px] text-[var(--go-text)]">
                  http://localhost:3000/api/auth/google/callback
                </code>{" "}
                en local)
              </p>
            </div>
            <div className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3.5 text-xs text-[var(--go-text-secondary)]">
              <p className="font-semibold text-[var(--go-text)]">
                3. Ajouter la clé Gemini
              </p>
              <p className="mt-1">
                Créez une clé sur Google AI Studio puis collez-la dans la
                section Clés d&apos;accès ci-dessous.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3.5 text-xs text-[var(--go-text-secondary)]">
              <p className="font-semibold text-[var(--go-text)]">
                4. Se connecter et démarrer
              </p>
              <p className="mt-1">
                Cliquez sur « Se connecter avec Google » puis ouvrez votre
                projet.
              </p>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Connections Status Cards */}
      {settingsLoading && !data ? (
        <div className="grid gap-5 md:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-3">
          {/* Google Workspace Card */}
          <Card
            as="section"
            className="flex min-w-0 flex-col justify-between overflow-hidden"
          >
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      data?.oauth.connected
                        ? "bg-[var(--go-success-container)] text-[var(--go-success)]"
                        : "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                    }`}
                  >
                    {data?.oauth.connected ? (
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-semibold text-[var(--go-text)]">
                      Google Workspace
                    </h2>
                    <p
                      title={data?.oauth.userEmail ?? undefined}
                      className="truncate text-xs text-[var(--go-muted)]"
                    >
                      {data?.oauth.connected
                        ? data.oauth.userEmail
                        : "Non connecté"}
                    </p>
                  </div>
                </div>
                <Badge tone={data?.oauth.connected ? "success" : "primary"}>
                  {data?.oauth.connected ? "Connecté" : "À connecter"}
                </Badge>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {GOOGLE_SERVICES.map((item) => {
                  const granted =
                    data?.oauth.scope.includes(item.scope) ?? false;
                  return (
                    <Badge
                      key={item.label}
                      tone={granted ? "success" : "neutral"}
                    >
                      {granted ? "✓ " : ""}
                      {item.label}
                    </Badge>
                  );
                })}
              </div>

              <div className="mt-3 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] px-3 py-2 text-[11px] text-[var(--go-text-secondary)]">
                <span className="font-semibold text-[var(--go-text)]">
                  Gmail Draft-First :
                </span>{" "}
                scope <code className="font-mono">gmail.compose</code>{" "}
                uniquement (zéro <code className="font-mono">gmail.send</code>).
              </div>

              {data?.oauth.connected && missingScopes.length > 0 && (
                <div className="mt-2 rounded-xl border border-amber-600/25 bg-[var(--go-warning-container)] px-3 py-2 text-[11px] text-[#92400E] dark:text-amber-300">
                  Permissions manquantes (<span className="font-mono tabular-nums">{missingScopes.length}</span>) : reconnectez le compte pour activer toutes les fonctions.
                </div>
              )}
            </div>

            <Button
              variant={data?.oauth.connected ? "secondary" : "primary"}
              loading={oauthStarting}
              onClick={() => void handleGoogleConnect()}
              data-testid="connect-google-btn"
              icon={<ShieldCheck className="h-4 w-4" />}
              className="mt-5 min-h-11 w-full sm:min-h-9"
            >
              {oauthStarting
                ? "Ouverture de Google..."
                : data?.oauth.connected
                  ? "Changer / reconnecter le compte"
                  : "Se connecter avec Google"}
            </Button>
          </Card>

          {/* Gemini AI Card */}
          <Card as="section" className="flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      data?.envStatus.geminiApiKey.configured
                        ? "bg-[var(--go-success-container)] text-[var(--go-success)]"
                        : "bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]"
                    }`}
                  >
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-[var(--go-text)]">
                      Assistant IA (Gemini)
                    </h2>
                    <p className="text-xs text-[var(--go-muted)]">
                      Factures PDF, veille mails &amp; captures
                    </p>
                  </div>
                </div>
                <Badge
                  tone={
                    data?.envStatus.geminiApiKey.configured
                      ? "success"
                      : "primary"
                  }
                >
                  {data?.envStatus.geminiApiKey.configured
                    ? "Prêt"
                    : "À activer"}
                </Badge>
              </div>

              {geminiResult && (
                <div
                  data-testid="gemini-test-result"
                  className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs ${
                    geminiResult.type === "success"
                      ? "border-emerald-600/25 bg-[var(--go-success-container)] text-[#047857] dark:text-emerald-300"
                      : "border-rose-600/25 bg-[var(--go-danger-container)] text-[var(--go-danger-on-container)]"
                  }`}
                >
                  {geminiResult.text}
                </div>
              )}
            </div>

            <Button
              variant="secondary"
              loading={testingGemini}
              onClick={() => void handleTestGemini()}
              data-testid="test-gemini-btn"
              icon={
                <Sparkles className="h-4 w-4 text-[var(--go-primary)]" />
              }
              className="mt-5 min-h-11 w-full sm:min-h-9"
            >
              {testingGemini ? "Test en cours..." : "Tester la connexion IA"}
            </Button>
          </Card>

          {/* Krisp CR Webhook Card */}
          <Card
            as="section"
            data-testid="settings-krisp-card"
            className="flex min-w-0 flex-col justify-between overflow-hidden"
          >
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--go-success-container)] text-[var(--go-success)]">
                    <Mic className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-semibold text-[var(--go-text)]">
                      Krisp (CR Auto)
                    </h2>
                    <p className="truncate text-xs text-[var(--go-muted)]">
                      Dossier Drive « Comptes rendus »
                    </p>
                  </div>
                </div>
                <Badge tone={isAdmin ? "success" : "neutral"}>
                  {isAdmin ? "Prêt" : "Admin"}
                </Badge>
              </div>

              <p className="mt-4 text-xs text-[var(--go-muted)]">
                {!isAdmin ? (
                  "Réservé aux administrateurs connectés pour consulter ou réinitialiser le lien webhook."
                ) : krispLoading ? (
                  "Chargement du lien webhook..."
                ) : activeKrispConfig ? (
                  <>
                    <span className="font-mono tabular-nums font-semibold text-[var(--go-text)]">
                      {activeKrispConfig.stats.totalMeetings}
                    </span>{" "}
                    CR reçu(s) ·{" "}
                    <span className="font-mono tabular-nums font-semibold text-[var(--go-text)]">
                      {activeKrispConfig.stats.savedToDriveCount}
                    </span>{" "}
                    enregistré(s) sur Drive
                  </>
                ) : (
                  "Lien webhook indisponible."
                )}
              </p>
            </div>

            <div className="mt-5 flex gap-2">
              <Button
                variant="secondary"
                disabled={!activeKrispConfig}
                onClick={async () => {
                  if (!activeKrispConfig) return;
                  await navigator.clipboard.writeText(
                    activeKrispConfig.webhookUrlWithSecret
                  );
                  showToast("Lien Webhook Krisp copié !");
                }}
                icon={<Copy className="h-3.5 w-3.5 text-[var(--go-primary)]" />}
                className="min-h-11 flex-1 sm:min-h-9"
              >
                Copier Webhook
              </Button>
              <IconButton
                variant="secondary"
                disabled={!isAdmin || rotatingKrisp}
                aria-label="Réinitialiser la clé secrète du webhook Krisp"
                title="Réinitialiser la clé secrète du webhook Krisp"
                onClick={() => setConfirmRotateKrisp(true)}
                icon={
                  <RefreshCw
                    className={`h-4 w-4 ${rotatingKrisp ? "animate-spin" : ""}`}
                  />
                }
                className="h-11 w-11 sm:h-9 sm:w-9"
              />
            </div>
          </Card>
        </div>
      )}

      {/* Settings Form */}
      <form onSubmit={handleSave} className="space-y-5">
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

        {/* Pennylane Card */}
        <Card as="section" padding="lg">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--go-primary-container)] text-[var(--go-primary-on-container)]">
              <Mail className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--go-text)]">
                Facturation Pennylane
              </h2>
              <p className="text-xs text-[var(--go-muted)]">
                Pré-remplit vos brouillons Gmail (Draft-First) lors de la
                validation d&apos;une facture 100 % HT.
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Input
              id="pennylaneEmail"
              type="email"
              label="Email fournisseurs Pennylane"
              value={pennylaneEmail}
              onChange={(e) => setPennylaneEmail(e.target.value)}
              className="min-h-11 sm:min-h-10"
            />

            <Input
              id="defaultCcEmails"
              type="text"
              label="Personnes en copie (CC)"
              value={defaultCcEmails}
              onChange={(e) => setDefaultCcEmails(e.target.value)}
              className="min-h-11 sm:min-h-10"
            />
          </div>
        </Card>

        {/* Technical Keys Accordion */}
        <Card as="section" padding="none" className="overflow-hidden">
          <button
            type="button"
            onClick={() => setTechKeysOpen((v) => !v)}
            aria-expanded={techKeysOpen}
            className="flex min-h-11 w-full items-center justify-between px-6 py-4 text-left transition-colors hover:bg-[var(--go-surface-subtle)]"
          >
            <div className="flex items-center gap-3">
              <Lock
                className="h-4 w-4 shrink-0 text-[var(--go-success)]"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-sm font-semibold text-[var(--go-text)]">
                  Clés d&apos;accès techniques (Google &amp; Gemini)
                </h2>
                <p className="text-xs text-[var(--go-muted)]">
                  {allReady
                    ? "Toutes les clés sont enregistrées et chiffrées."
                    : "À renseigner lors de la première configuration."}
                </p>
              </div>
            </div>
            {techKeysOpen ? (
              <ChevronUp className="h-4 w-4 text-[var(--go-muted)]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[var(--go-muted)]" />
            )}
          </button>

          {techKeysOpen && (
            <div className="grid gap-4 border-t border-[var(--go-border)] p-6 md:grid-cols-3">
              <Input
                id="googleClientId"
                type="text"
                label="ID Client Google"
                value={googleClientId}
                onChange={(e) => setGoogleClientId(e.target.value)}
                placeholder={
                  data?.envStatus.googleClientId.masked ??
                  "xxxx.apps.googleusercontent.com"
                }
                tabular
                className="min-h-11 text-xs sm:min-h-10"
              />

              <Input
                id="googleClientSecret"
                type="password"
                label="Secret Client Google"
                value={googleClientSecret}
                onChange={(e) => setGoogleClientSecret(e.target.value)}
                placeholder={
                  data?.envStatus.googleClientSecret.masked ?? "GOCSPX-..."
                }
                tabular
                className="min-h-11 text-xs sm:min-h-10"
              />

              <Input
                id="geminiApiKey"
                type="password"
                label="Clé API Gemini"
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                placeholder={
                  data?.envStatus.geminiApiKey.masked ?? "AIzaSy..."
                }
                tabular
                className="min-h-11 text-xs sm:min-h-10"
              />
            </div>
          )}
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div
            data-testid="prod-lock-banner"
            className="flex items-center gap-2.5 rounded-xl border border-emerald-600/25 bg-[var(--go-success-container)] px-3.5 py-2 text-xs text-[#047857] dark:text-emerald-300"
          >
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Vos dossiers de production Drive (PROD) sont strictement
              protégés en lecture seule
              {prodImmutableIds.length > 0 ? (
                <>
                  {" "}
                  (
                  <span className="font-mono tabular-nums font-semibold">
                    {prodImmutableIds.length}
                  </span>{" "}
                  nœuds verrouillés)
                </>
              ) : null}
              .
            </span>
          </div>

          <Button
            type="submit"
            variant="primary"
            loading={saving}
            data-testid="save-settings-btn"
            className="min-h-11 w-full sm:min-h-9 sm:w-auto"
          >
            {saving ? "Enregistrement..." : "Enregistrer"}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmRotateKrisp}
        onClose={() => setConfirmRotateKrisp(false)}
        onConfirm={() => void handleRotateKrispSecret()}
        tone="danger"
        title="Réinitialiser la clé secrète Krisp ?"
        description="Régénérer cette clé désactivera immédiatement l'ancien lien webhook configuré dans Krisp."
        confirmLabel="Réinitialiser la clé"
        cancelLabel="Annuler"
        loading={rotatingKrisp}
      />
    </div>
  );
}
