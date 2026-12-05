"use client";

import {
  AlertTriangle,
  ArrowRight,
  BookUser,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  Kanban,
  Pencil,
  Plus,
  Sparkles,
  Table2,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useShell } from "@/components/ShellContext";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Skeleton,
  Textarea,
} from "@/components/ui";
import {
  PIPELINE_STAGES,
  PIPELINE_STAGE_META,
  type BriefKind,
  type PipelineItemType,
  type PipelineStage,
  type SerializedPipelineItem,
} from "@/lib/talents/pipeline-service";
import { showToast } from "@/lib/toast";
import type { SerializedVendor } from "@/lib/vendors/vendor-service";

interface BudgetLineOption {
  id: string;
  category: string;
  objet: string;
  preOpTotalHt: number;
  postOpTotalHt: number;
}

interface PipelineApiResponse {
  items: SerializedPipelineItem[];
  kpis: {
    totalCount: number;
    progressPct: number;
    publishedCount: number;
    invoicedCount: number;
    totalFeeHt: number;
    alertsCount: number;
  };
  budgetLines: BudgetLineOption[];
}

interface ItemFormState {
  name: string;
  vendorId: string;
  itemType: PipelineItemType;
  agency: string;
  platform: string;
  deliverable: string;
  stage: PipelineStage;
  shootDate: string;
  publishDate: string;
  feeHt: string;
  contractSigned: boolean;
  sparkCode: string;
  contentUrl: string;
  budgetLineId: string;
  notes: string;
}

const EMPTY_FORM: ItemFormState = {
  name: "",
  vendorId: "",
  itemType: "INFLUENCE",
  agency: "",
  platform: "YouTube",
  deliverable: "",
  stage: "BRIEF",
  shootDate: "",
  publishDate: "",
  feeHt: "0",
  contractSigned: false,
  sparkCode: "",
  contentUrl: "",
  budgetLineId: "",
  notes: "",
};

function formatEur(val: number): string {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(
    Math.round(val)
  )}\u00A0€`;
}

export function TalentsPipelineWorkspace() {
  const { status: shellStatus } = useShell();
  const activeProject = shellStatus?.activeProject ?? null;
  const projectId = activeProject?.id ?? null;

  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [typeFilter, setTypeFilter] = useState<"ALL" | PipelineItemType>("ALL");
  const [alertsOnly, setAlertsOnly] = useState(false);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PipelineApiResponse | null>(null);
  const [directoryVendors, setDirectoryVendors] = useState<SerializedVendor[]>(
    []
  );

  // Create / Edit modal
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SerializedPipelineItem | null>(
    null
  );
  const [form, setForm] = useState<ItemFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Directory picker modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickingVendorId, setPickingVendorId] = useState<string | null>(null);

  // Brief generation modal
  const [briefItem, setBriefItem] = useState<SerializedPipelineItem | null>(
    null
  );
  const [briefKind, setBriefKind] = useState<BriefKind>("INFLUENCE");
  const [generatingBrief, setGeneratingBrief] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] =
    useState<SerializedPipelineItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadPipeline = useCallback(async () => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/talents`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as PipelineApiResponse;
      setData(json);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadPipeline();
    };
    void run();
    return () => {
      active = false;
    };
  }, [loadPipeline]);

  const loadDirectoryForPicker = useCallback(async () => {
    try {
      const res = await fetch("/api/vendors", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { vendors?: SerializedVendor[] };
      setDirectoryVendors(json.vendors ?? []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!pickerOpen || directoryVendors.length > 0) return;
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadDirectoryForPicker();
    };
    void run();
    return () => {
      active = false;
    };
  }, [pickerOpen, directoryVendors.length, loadDirectoryForPicker]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const budgetLines = useMemo(() => data?.budgetLines ?? [], [data]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (typeFilter !== "ALL" && item.itemType !== typeFilter) return false;
      if (alertsOnly && item.alerts.length === 0) return false;
      return true;
    });
  }, [items, typeFilter, alertsOnly]);

  function openCreateModal() {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setFormModalOpen(true);
  }

  function openEditModal(item: SerializedPipelineItem) {
    setEditingItem(item);
    setForm({
      name: item.name,
      vendorId: item.vendorId ?? "",
      itemType: item.itemType,
      agency: item.agency ?? "",
      platform: item.platform ?? "",
      deliverable: item.deliverable,
      stage: item.stage,
      shootDate: item.shootDate ?? "",
      publishDate: item.publishDate ?? "",
      feeHt: String(item.feeHt ?? 0),
      contractSigned: item.contractSigned,
      sparkCode: item.sparkCode ?? "",
      contentUrl: item.contentUrl ?? "",
      budgetLineId: item.budgetLineId ?? "",
      notes: item.notes ?? "",
    });
    setFormModalOpen(true);
  }

  async function handleAdvanceStage(item: SerializedPipelineItem) {
    if (!projectId) return;
    const nextIdx = item.stageIndex + 1;
    if (nextIdx >= PIPELINE_STAGES.length) return;
    const nextStage = PIPELINE_STAGES[nextIdx];

    // Optimistic UI update
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((x) =>
          x.id === item.id
            ? {
                ...x,
                stage: nextStage,
                stageIndex: nextIdx,
                contractSigned: x.contractSigned || nextIdx >= 2,
              }
            : x
        ),
      };
    });

    const res = await fetch(`/api/projects/${projectId}/talents/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: nextStage }),
    });
    if (!res.ok) {
      showToast("Erreur lors du changement d'étape.", "error");
      await loadPipeline();
      return;
    }
    showToast(
      `${item.name} → ${PIPELINE_STAGE_META[nextStage].label}`
    );
    await loadPipeline();
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId || !form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        vendorId: form.vendorId || null,
        itemType: form.itemType,
        agency: form.agency.trim() || null,
        platform: form.platform.trim() || null,
        deliverable: form.deliverable.trim() || "Livrable à préciser",
        stage: form.stage,
        shootDate: form.shootDate.trim() || null,
        publishDate: form.publishDate.trim() || null,
        feeHt: Number(form.feeHt) || 0,
        contractSigned: form.contractSigned,
        sparkCode: form.sparkCode.trim() || null,
        contentUrl: form.contentUrl.trim() || null,
        budgetLineId: form.budgetLineId || null,
        notes: form.notes.trim() || null,
      };

      const url = editingItem
        ? `/api/projects/${projectId}/talents/${editingItem.id}`
        : `/api/projects/${projectId}/talents`;
      const res = await fetch(url, {
        method: editingItem ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        driveWarning?: string | null;
      };
      if (!res.ok) {
        showToast(json.error ?? "Erreur d'enregistrement.", "error");
        return;
      }
      showToast(
        editingItem
          ? `« ${form.name} » mis à jour.`
          : `« ${form.name} » ajouté à la pipeline.${json.driveWarning ? ` (${json.driveWarning})` : ""}`
      );
      setFormModalOpen(false);
      await loadPipeline();
    } finally {
      setSaving(false);
    }
  }

  async function handlePickFromDirectory(vendor: SerializedVendor) {
    if (!projectId) return;
    setPickingVendorId(vendor.id);
    try {
      const res = await fetch(`/api/projects/${projectId}/talents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: vendor.name,
          vendorId: vendor.id,
          itemType: vendor.contactType === "INFLUENCE" ? "INFLUENCE" : "PRESTA",
          agency: vendor.agency,
          platform:
            vendor.contactType === "INFLUENCE"
              ? "YouTube"
              : vendor.contactType === "UEFN"
                ? "Fortnite UEFN"
                : "Production",
          deliverable: vendor.specialty || "Livrable à préciser",
        }),
      });
      if (!res.ok) {
        showToast("Impossible d'ajouter ce contact.", "error");
        return;
      }
      showToast(`${vendor.name} ajouté à la pipeline !`);
      setPickerOpen(false);
      await loadPipeline();
    } finally {
      setPickingVendorId(null);
    }
  }

  function openBriefModal(item: SerializedPipelineItem) {
    setBriefItem(item);
    setBriefKind(
      item.itemType === "PRESTA"
        ? "PRESTA"
        : /event|animation|stand|live/i.test(`${item.platform ?? ""} ${item.deliverable}`)
          ? "EVENT"
          : "INFLUENCE"
    );
  }

  async function handleGenerateBrief() {
    if (!projectId || !briefItem) return;
    setGeneratingBrief(true);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/talents/${briefItem.id}/brief`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ briefKind }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        briefDocUrl?: string;
        title?: string;
        error?: string;
      };
      if (!res.ok) {
        showToast(
          json.error ?? "Impossible de générer le Brief Google Doc.",
          "error"
        );
        return;
      }
      showToast(`Brief créé dans Drive : « ${json.title ?? briefItem.name} »`);
      setBriefItem(null);
      await loadPipeline();
    } finally {
      setGeneratingBrief(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (!projectId || !deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/talents/${deleteTarget.id}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        showToast("Suppression impossible.", "error");
        return;
      }
      showToast(`« ${deleteTarget.name} » retiré de la pipeline.`);
      setDeleteTarget(null);
      await loadPipeline();
    } finally {
      setDeleting(false);
    }
  }

  const filteredPickerVendors = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return directoryVendors.filter((v) =>
      !q
        ? true
        : `${v.name} ${v.specialty ?? ""} ${v.agency ?? ""}`
            .toLowerCase()
            .includes(q)
    );
  }, [directoryVendors, pickerSearch]);

  if (!projectId) {
    return (
      <EmptyState
        icon={<Sparkles className="h-6 w-6" />}
        title="Aucun projet actif sélectionné"
        description="Sélectionnez un projet dans la barre latérale pour piloter sa Pipeline Talents & Prod."
      />
    );
  }

  const kpis = data?.kpis ?? {
    totalCount: 0,
    progressPct: 0,
    publishedCount: 0,
    invoicedCount: 0,
    totalFeeHt: 0,
    alertsCount: 0,
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
              Talents &amp; Prod
            </h1>
            <Badge
              tone="primary"
              icon={<Sparkles className="h-3 w-3" aria-hidden="true" />}
            >
              Pipeline 7 étapes · Brief → Facturé HT
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--go-muted)]">
            {activeProject
              ? `${activeProject.client} — ${activeProject.nomJeu} (CP ${activeProject.codeProjet})`
              : "Projet actif"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => setPickerOpen(true)}
            data-testid="pipeline-pick-directory-btn"
            icon={<BookUser className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Piocher dans l&apos;Annuaire
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={openCreateModal}
            data-testid="pipeline-add-item-btn"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Ajouter un talent / presta
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card padding="md">
          <p className="text-xs text-[var(--go-muted)]">Avancement pipeline</p>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="go-tabular font-mono text-2xl font-bold text-[var(--go-text)]">
              {kpis.progressPct}%
            </span>
            <span className="go-tabular font-mono text-xs text-[var(--go-muted)]">
              {kpis.publishedCount}/{kpis.totalCount} publiés
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--go-surface-subtle)]">
            <div
              className="h-full bg-[var(--go-primary-solid)] transition-all"
              style={{ width: `${kpis.progressPct}%` }}
            />
          </div>
        </Card>

        <Card padding="md">
          <p className="text-xs text-[var(--go-muted)]">
            Cachets &amp; Prod engagés HT
          </p>
          <p className="go-tabular mt-1.5 font-mono text-2xl font-bold text-[var(--go-text)]">
            {formatEur(kpis.totalFeeHt)}
          </p>
          <p className="mt-1 text-xs text-[var(--go-muted)]">
            {kpis.invoicedCount} facturé{kpis.invoicedCount > 1 ? "s" : ""} ·{" "}
            <Link
              href="/budget"
              className="text-[var(--go-primary)] hover:underline"
            >
              Voir Budget
            </Link>
          </p>
        </Card>

        <Card padding="md">
          <p className="text-xs text-[var(--go-muted)]">Alertes conformité</p>
          <p
            className={`go-tabular mt-1.5 font-mono text-2xl font-bold ${
              kpis.alertsCount > 0
                ? "text-[var(--go-warning)]"
                : "text-[var(--go-success)]"
            }`}
          >
            {kpis.alertsCount}
          </p>
          <p className="mt-1 text-xs text-[var(--go-muted)]">
            Contrats · URSSAF &gt; 3k€ · Spark Codes
          </p>
        </Card>

        <Card padding="md" className="flex flex-col justify-between gap-2">
          <p className="text-xs text-[var(--go-muted)]">Synchronisation auto</p>
          <p className="text-xs text-[var(--go-text-secondary)]">
            Dossiers Drive <span className="font-mono">05. Talents</span>, Brief
            Google Doc 1-clic et passage auto en{" "}
            <strong>Facturé HT</strong> dès validation facture.
          </p>
        </Card>
      </div>

      {/* Controls */}
      <Card padding="sm" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                  viewMode === "table"
                    ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-sm"
                    : "text-[var(--go-muted)]"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Tableau
              </button>
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                  viewMode === "kanban"
                    ? "bg-[var(--go-surface)] text-[var(--go-text)] shadow-sm"
                    : "text-[var(--go-muted)]"
                }`}
              >
                <Kanban className="h-3.5 w-3.5" />
                Kanban 7 étapes
              </button>
            </div>

            <select
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as "ALL" | PipelineItemType)
              }
              className="rounded-xl border border-[var(--go-border-strong)] bg-[var(--go-surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--go-text)]"
            >
              <option value="ALL">Tous (Talents + Prestas)</option>
              <option value="INFLUENCE">Influenceurs / Talents</option>
              <option value="PRESTA">Prestataires Prod / UEFN</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 px-2 text-xs text-[var(--go-muted)] select-none">
              <input
                type="checkbox"
                checked={alertsOnly}
                onChange={(e) => setAlertsOnly(e.target.checked)}
                className="accent-[var(--go-primary)]"
              />
              <span>Alertes uniquement</span>
            </label>
          </div>
        </div>

        {/* Main Content */}
        {loading ? (
          <div className="space-y-2 py-4">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : filteredItems.length === 0 ? (
          <EmptyState
            compact
            icon={<Sparkles className="h-5 w-5" />}
            title="Aucun élément dans la pipeline"
            description="Ajoutez un influenceur ou prestataire depuis votre Annuaire (ou manuellement) pour suivre son brief, son contrat, sa production et sa facturation HT."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPickerOpen(true)}
                >
                  Piocher dans l&apos;Annuaire
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={openCreateModal}
                >
                  Ajouter un talent / presta
                </Button>
              </div>
            }
          />
        ) : viewMode === "table" ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--go-border)] text-[var(--go-muted)]">
                  <th className="py-2.5 pr-3 font-semibold">
                    Talent / Presta &amp; Livrable
                  </th>
                  <th className="px-3 py-2.5 font-semibold">Dates</th>
                  <th className="px-3 py-2.5 font-semibold">
                    Progression (7 étapes)
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    Montant HT
                  </th>
                  <th className="px-3 py-2.5 font-semibold">Conformité</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--go-border)]">
                {filteredItems.map((item) => {
                  const stageMeta = PIPELINE_STAGE_META[item.stage];
                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[var(--go-surface-subtle)]/70"
                    >
                      <td className="min-w-[220px] py-3 pr-3 align-top">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[var(--go-text)]">
                            {item.name}
                          </span>
                          <Badge tone="neutral">
                            {item.itemType === "INFLUENCE"
                              ? "Talent"
                              : "Presta"}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-[var(--go-text-secondary)]">
                          {item.deliverable}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--go-muted)]">
                          {item.platform && (
                            <span className="rounded-md bg-[var(--go-surface-subtle)] px-1.5 py-0.5 font-medium">
                              {item.platform}
                            </span>
                          )}
                          {item.agency && <span>{item.agency}</span>}
                          {item.budgetLineLabel && (
                            <span className="truncate font-mono">
                              · {item.budgetLineLabel}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-3 align-top font-mono whitespace-nowrap text-[var(--go-muted)]">
                        <div>
                          Prod :{" "}
                          <span className="text-[var(--go-text)]">
                            {item.shootDate || "—"}
                          </span>
                        </div>
                        <div className="mt-0.5">
                          Publi :{" "}
                          <span className="font-semibold text-[var(--go-text)]">
                            {item.publishDate || "—"}
                          </span>
                        </div>
                      </td>

                      <td className="min-w-[180px] px-3 py-3 align-top">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--go-primary)]">
                            {stageMeta.label}
                          </span>
                          <span className="go-tabular font-mono text-[11px] text-[var(--go-muted)]">
                            {item.stageIndex + 1}/7
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {PIPELINE_STAGES.map((s, idx) => (
                            <span
                              key={s}
                              title={PIPELINE_STAGE_META[s].label}
                              className={`h-2 flex-1 rounded-full ${
                                idx <= item.stageIndex
                                  ? "bg-[var(--go-primary-solid)]"
                                  : "bg-[var(--go-surface-subtle)]"
                              }`}
                            />
                          ))}
                        </div>
                      </td>

                      <td className="go-tabular px-3 py-3 text-right align-top font-mono font-bold whitespace-nowrap text-[var(--go-text)]">
                        {formatEur(item.feeHt)}
                        {item.invoiceNumber && (
                          <div className="mt-0.5 text-[11px] font-normal text-[var(--go-success)]">
                            Fact. #{item.invoiceNumber}
                          </div>
                        )}
                      </td>

                      <td className="min-w-[170px] px-3 py-3 align-top">
                        {item.alerts.length === 0 ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--go-success)]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Conforme
                          </span>
                        ) : (
                          <div className="flex flex-col items-start gap-1">
                            {item.alerts.map((a) => (
                              <Badge
                                key={a.code}
                                tone={a.tone === "danger" ? "danger" : "warning"}
                                icon={<AlertTriangle className="h-3 w-3" />}
                              >
                                {a.label}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-3 pl-3 text-right align-top whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {item.briefDocUrl ? (
                            <a
                              href={item.briefDocUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--go-text)] hover:border-[var(--go-primary)]"
                            >
                              <FileText className="h-3 w-3 text-[var(--go-primary)]" />
                              Brief Doc
                              <ExternalLink className="h-3 w-3 text-[var(--go-muted)]" />
                            </a>
                          ) : (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openBriefModal(item)}
                              icon={<FileText className="h-3 w-3" />}
                            >
                              Brief Doc
                            </Button>
                          )}

                          {item.driveFolderUrl && (
                            <a
                              href={item.driveFolderUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Ouvrir dossier Drive 05. Talents"
                              className="inline-flex items-center justify-center rounded-lg border border-[var(--go-border)] p-1.5 text-[var(--go-muted)] hover:text-[var(--go-primary)]"
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                            </a>
                          )}

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(item)}
                            icon={<Pencil className="h-3.5 w-3.5" />}
                          >
                            <span className="sr-only">Modifier</span>
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(item)}
                            icon={<Trash2 className="h-3.5 w-3.5 text-rose-500" />}
                          >
                            <span className="sr-only">Supprimer</span>
                          </Button>

                          {item.stageIndex < PIPELINE_STAGES.length - 1 ? (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => void handleAdvanceStage(item)}
                              icon={<ArrowRight className="h-3 w-3" />}
                              iconPosition="right"
                            >
                              Étape suivante
                            </Button>
                          ) : (
                            <Badge tone="success">Soldé</Badge>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Kanban 7 étapes */
          <div className="flex gap-3 overflow-x-auto pb-2">
            {PIPELINE_STAGES.map((stageKey) => {
              const meta = PIPELINE_STAGE_META[stageKey];
              const colItems = filteredItems.filter(
                (i) => i.stage === stageKey
              );
              return (
                <div
                  key={stageKey}
                  className="w-60 shrink-0 space-y-2.5 rounded-2xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--go-text)]">
                      {meta.shortLabel}
                    </span>
                    <span className="go-tabular rounded-md bg-[var(--go-surface)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--go-muted)]">
                      {colItems.length}
                    </span>
                  </div>

                  {colItems.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[var(--go-border)] py-5 text-center text-[11px] text-[var(--go-muted)]">
                      Aucun élément
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {colItems.map((item) => (
                        <div
                          key={item.id}
                          className="space-y-2 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface)] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="text-left text-xs font-bold text-[var(--go-text)] hover:text-[var(--go-primary)]"
                            >
                              {item.name}
                            </button>
                            <span className="go-tabular shrink-0 font-mono text-[11px] font-semibold text-[var(--go-muted)]">
                              {formatEur(item.feeHt)}
                            </span>
                          </div>
                          <p className="line-clamp-2 text-[11px] text-[var(--go-muted)]">
                            {item.deliverable}
                          </p>
                          {item.publishDate && (
                            <p className="font-mono text-[11px] text-[var(--go-muted)]">
                              Publi : {item.publishDate}
                            </p>
                          )}
                          {item.alerts[0] && (
                            <Badge
                              tone={
                                item.alerts[0].tone === "danger"
                                  ? "danger"
                                  : "warning"
                              }
                            >
                              {item.alerts[0].label}
                            </Badge>
                          )}
                          {item.stageIndex < PIPELINE_STAGES.length - 1 && (
                            <Button
                              variant="tonal"
                              size="sm"
                              className="w-full"
                              onClick={() => void handleAdvanceStage(item)}
                            >
                              →{" "}
                              {
                                PIPELINE_STAGE_META[
                                  PIPELINE_STAGES[item.stageIndex + 1]
                                ].shortLabel
                              }
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Create / Edit Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        ariaLabel={
          editingItem
            ? `Modifier ${editingItem.name}`
            : "Ajouter un talent ou prestataire au projet"
        }
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--go-border)] pb-3">
            <h2 className="text-base font-bold text-[var(--go-text)]">
              {editingItem
                ? `Modifier « ${editingItem.name} »`
                : "Ajouter un talent / prestataire au projet"}
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setFormModalOpen(false)}
            >
              Fermer
            </Button>
          </div>
          <form onSubmit={(e) => void handleSaveForm(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Nom du talent ou prestataire *"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="ex : Michou, Wingo, Vysena Studios..."
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--go-text-secondary)]">
                  Type
                </label>
                <select
                  value={form.itemType}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      itemType: e.target.value as PipelineItemType,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-2 text-xs text-[var(--go-text)]"
                >
                  <option value="INFLUENCE">
                    Influenceur / Talent (crée dossier Drive 05. Talents)
                  </option>
                  <option value="PRESTA">Prestataire Prod / UEFN</option>
                </select>
              </div>
            </div>

            <Input
              label="Livrable attendu *"
              required
              value={form.deliverable}
              onChange={(e) =>
                setForm((p) => ({ ...p, deliverable: e.target.value }))
              }
              placeholder="ex : 1 TikTok dédié + 2 Stories IG, Map Fortnite V1..."
            />

            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Plateforme / Format"
                value={form.platform}
                onChange={(e) =>
                  setForm((p) => ({ ...p, platform: e.target.value }))
                }
                placeholder="YouTube, TikTok, Instagram, UEFN..."
              />
              <Input
                label="Agence"
                value={form.agency}
                onChange={(e) =>
                  setForm((p) => ({ ...p, agency: e.target.value }))
                }
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--go-text-secondary)]">
                  Étape actuelle
                </label>
                <select
                  value={form.stage}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      stage: e.target.value as PipelineStage,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-2 text-xs text-[var(--go-text)]"
                >
                  {PIPELINE_STAGES.map((s) => (
                    <option key={s} value={s}>
                      {PIPELINE_STAGE_META[s].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Date tournage / prod"
                type="date"
                value={form.shootDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, shootDate: e.target.value }))
                }
              />
              <Input
                label="Date publication / livraison"
                type="date"
                value={form.publishDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, publishDate: e.target.value }))
                }
              />
              <Input
                label="Montant HT (€)"
                type="number"
                min="0"
                step="0.01"
                value={form.feeHt}
                onChange={(e) =>
                  setForm((p) => ({ ...p, feeHt: e.target.value }))
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--go-text-secondary)]">
                  Poste budgétaire lié (passage auto Facturé HT)
                </label>
                <select
                  value={form.budgetLineId}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, budgetLineId: e.target.value }))
                  }
                  className="w-full rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-2 text-xs text-[var(--go-text)]"
                >
                  <option value="">Aucun poste lié</option>
                  {budgetLines.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.category} — {b.objet} ({formatEur(b.preOpTotalHt)})
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Spark Code / Référence"
                value={form.sparkCode}
                onChange={(e) =>
                  setForm((p) => ({ ...p, sparkCode: e.target.value }))
                }
                placeholder="ex : #SPK-948201"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="pipeline-contract-signed"
                type="checkbox"
                checked={form.contractSigned}
                onChange={(e) =>
                  setForm((p) => ({ ...p, contractSigned: e.target.checked }))
                }
                className="accent-[var(--go-primary)]"
              />
              <label
                htmlFor="pipeline-contract-signed"
                className="text-xs font-medium text-[var(--go-text)]"
              >
                Contrat signé / Devis validé
              </label>
            </div>

            <Textarea
              label="Notes / Contraintes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setFormModalOpen(false)}
              >
                Annuler
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {editingItem ? "Enregistrer" : "Ajouter à la pipeline"}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Pick from Directory Modal */}
      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        ariaLabel="Piocher dans l'Annuaire Agence"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3 p-5">
          <div className="flex items-start justify-between gap-2 border-b border-[var(--go-border)] pb-3">
            <div>
              <h2 className="text-base font-bold text-[var(--go-text)]">
                Piocher dans l&apos;Annuaire Agence
              </h2>
              <p className="mt-0.5 text-xs text-[var(--go-muted)]">
                Ajoutez un influenceur, créateur UEFN ou prestataire déjà référencé dans la pipeline du projet actif.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setPickerOpen(false)}>
              Fermer
            </Button>
          </div>
          <Input
            label="Rechercher"
            value={pickerSearch}
            onChange={(e) => setPickerSearch(e.target.value)}
            placeholder="Nom, spécialité, agence..."
          />
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {filteredPickerVendors.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--go-muted)]">
                Aucun contact dans l&apos;annuaire.{" "}
                <Link
                  href="/directory"
                  className="font-semibold text-[var(--go-primary)] hover:underline"
                >
                  Importer vos Sheets Drive depuis Annuaire &amp; URSSAF
                </Link>
              </p>
            ) : (
              filteredPickerVendors.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[var(--go-text)]">{v.name}</p>
                    <p className="truncate text-[11px] text-[var(--go-muted)]">
                      {v.specialty || v.agency || v.contactType}
                      {v.rateRange ? ` · ${v.rateRange}` : ""}
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={pickingVendorId === v.id}
                    onClick={() => void handlePickFromDirectory(v)}
                  >
                    Ajouter
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Adaptive Brief Google Doc Modal */}
      <Modal
        open={Boolean(briefItem)}
        onClose={() => setBriefItem(null)}
        ariaLabel={`Générer le Brief Google Doc pour ${briefItem?.name ?? ""}`}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-2 border-b border-[var(--go-border)] pb-3">
            <div>
              <h2 className="text-base font-bold text-[var(--go-text)]">
                Générer le Brief Google Doc — {briefItem?.name ?? ""}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--go-muted)]">
                Pré-rempli automatiquement depuis la Fiche Projet (contexte, KPIs, clients) et les livrables de la pipeline.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setBriefItem(null)}>
              Fermer
            </Button>
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[var(--go-text-secondary)]">
              Modèle de brief adaptatif
            </label>
            <div className="grid gap-2">
              {(
                [
                  {
                    id: "INFLUENCE",
                    title: "Brief Influenceur / Contenu RS",
                    desc: "Contexte marque, livrables, dates, mentions légales ARPP (#CollaborationCommerciale), validation V1 & Spark Code.",
                  },
                  {
                    id: "EVENT",
                    title: "Brief Animation & Événement",
                    desc: "Déroulé jour J, logistique/repérage, charte visuelle, prise de parole et contacts terrain.",
                  },
                  {
                    id: "PRESTA",
                    title: "Brief Production / Créateur UEFN",
                    desc: "Cahier des charges technique, jalons QA/Validation, livraisons 04. Prod et conformité facturation HT.",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBriefKind(opt.id)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    briefKind === opt.id
                      ? "border-[var(--go-primary)] bg-[var(--go-primary-container)]/50"
                      : "border-[var(--go-border)] bg-[var(--go-surface-subtle)]"
                  }`}
                >
                  <p className="text-xs font-bold text-[var(--go-text)]">
                    {opt.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--go-muted)]">
                    {opt.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setBriefItem(null)}>
              Annuler
            </Button>
            <Button
              variant="primary"
              loading={generatingBrief}
              onClick={() => void handleGenerateBrief()}
              icon={<FileText className="h-3.5 w-3.5" />}
            >
              Créer le Google Doc dans Drive
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirmed()}
        loading={deleting}
        tone="danger"
        title={`Retirer « ${deleteTarget?.name ?? ""} » de la pipeline ?`}
        description="Les fichiers déjà créés dans Google Drive (dossier 05. Talents, Brief Doc) ne seront pas supprimés."
        confirmLabel="Retirer"
      />
    </div>
  );
}
