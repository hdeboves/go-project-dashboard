"use client";

import {
  AlertTriangle,
  BookUser,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useRouter } from "next/navigation";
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
import { showToast } from "@/lib/toast";
import type {
  SerializedVendor,
  VendorContactType,
  VigilanceStatus,
} from "@/lib/vendors/vendor-service";

const TYPE_LABELS: Record<VendorContactType, string> = {
  INFLUENCE: "Influenceur",
  UEFN: "Créateur UEFN",
  PRESTA: "Prestataire",
};

function renderVigilanceBadge(status: VigilanceStatus) {
  if (status === "VALID") {
    return (
      <Badge tone="success" icon={<CheckCircle2 className="h-3 w-3" />}>
        URSSAF OK
      </Badge>
    );
  }
  if (status === "EXPIRING_SOON") {
    return (
      <Badge tone="warning" icon={<AlertTriangle className="h-3 w-3" />}>
        Expire bientôt
      </Badge>
    );
  }
  if (status === "EXPIRED") {
    return (
      <Badge tone="danger" icon={<AlertTriangle className="h-3 w-3" />}>
        URSSAF expirée
      </Badge>
    );
  }
  return <Badge tone="neutral">URSSAF absente</Badge>;
}

interface VendorFormState {
  name: string;
  contactType: VendorContactType;
  specialty: string;
  agency: string;
  contactPerson: string;
  email: string;
  phone: string;
  discord: string;
  siret: string;
  rateRange: string;
  rating: string;
  mediaKitUrl: string;
  pastProjectsText: string;
  ownerName: string;
  notes: string;
}

const EMPTY_FORM: VendorFormState = {
  name: "",
  contactType: "INFLUENCE",
  specialty: "",
  agency: "",
  contactPerson: "",
  email: "",
  phone: "",
  discord: "",
  siret: "",
  rateRange: "",
  rating: "",
  mediaKitUrl: "",
  pastProjectsText: "",
  ownerName: "",
  notes: "",
};

function vendorToForm(v: SerializedVendor): VendorFormState {
  return {
    name: v.name,
    contactType: v.contactType,
    specialty: v.specialty ?? "",
    agency: v.agency ?? "",
    contactPerson: v.contactPerson ?? "",
    email: v.email ?? "",
    phone: v.phone ?? "",
    discord: v.discord ?? "",
    siret: v.siret ?? "",
    rateRange: v.rateRange ?? "",
    rating: v.rating ? String(v.rating) : "",
    mediaKitUrl: v.mediaKitUrl ?? "",
    pastProjectsText: v.pastProjects.join(", "),
    ownerName: v.ownerName ?? "",
    notes: v.notes ?? "",
  };
}

export function DirectoryWorkspace() {
  const router = useRouter();
  const { status: shellStatus } = useShell();
  const activeProject = shellStatus?.activeProject ?? null;
  const isAdmin = shellStatus?.currentUser?.role === "ADMIN";

  const [vendors, setVendors] = useState<SerializedVendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [filterType, setFilterType] = useState<"ALL" | VendorContactType>("ALL");
  const [urssafOnly, setUrssafOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addingToProjectId, setAddingToProjectId] = useState<string | null>(null);

  // Create/Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<SerializedVendor | null>(
    null
  );
  const [form, setForm] = useState<VendorFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<SerializedVendor | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const loadVendors = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/vendors", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { vendors?: SerializedVendor[] };
      const list = json.vendors ?? [];
      setVendors(list);
      setSelectedId((prev) =>
        prev && list.some((v) => v.id === prev) ? prev : list[0]?.id ?? null
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadVendors();
    };
    void run();
    return () => {
      active = false;
    };
  }, [loadVendors]);

  const counts = useMemo(() => {
    return {
      ALL: vendors.length,
      INFLUENCE: vendors.filter((v) => v.contactType === "INFLUENCE").length,
      UEFN: vendors.filter((v) => v.contactType === "UEFN").length,
      PRESTA: vendors.filter((v) => v.contactType === "PRESTA").length,
      URSSAF_OK: vendors.filter((v) => v.vigilanceStatus === "VALID").length,
    };
  }, [vendors]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vendors.filter((v) => {
      if (filterType !== "ALL" && v.contactType !== filterType) return false;
      if (
        urssafOnly &&
        v.vigilanceStatus !== "VALID" &&
        v.vigilanceStatus !== "EXPIRING_SOON"
      ) {
        return false;
      }
      if (!q) return true;
      return `${v.name} ${v.specialty ?? ""} ${v.agency ?? ""} ${v.contactPerson ?? ""} ${v.email ?? ""} ${v.discord ?? ""} ${v.ownerName ?? ""} ${v.pastProjects.join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [vendors, filterType, urssafOnly, search]);

  const selectedVendor =
    filtered.find((v) => v.id === selectedId) ?? filtered[0] ?? null;

  async function handleImportFromDrive() {
    setImporting(true);
    try {
      const res = await fetch("/api/vendors/import-drive", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        createdCount?: number;
        updatedCount?: number;
        mediaKitsLinked?: number;
        sourcesFound?: string[];
        warnings?: string[];
        error?: string;
      };
      if (!res.ok) {
        showToast(
          json.error ??
            "Impossible de synchroniser depuis Drive. Vérifiez votre connexion Google Workspace.",
          "error"
        );
        return;
      }
      showToast(
        `Annuaire synchronisé : +${json.createdCount ?? 0} créés, ${json.updatedCount ?? 0} mis à jour, ${json.mediaKitsLinked ?? 0} Media Kits liés.`
      );
      await loadVendors();
    } finally {
      setImporting(false);
    }
  }

  function openCreateModal() {
    setEditingVendor(null);
    setForm({
      ...EMPTY_FORM,
      contactType: filterType === "ALL" ? "INFLUENCE" : filterType,
    });
    setModalOpen(true);
  }

  function openEditModal(v: SerializedVendor) {
    setEditingVendor(v);
    setForm(vendorToForm(v));
    setModalOpen(true);
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        contactType: form.contactType,
        specialty: form.specialty.trim() || null,
        agency: form.agency.trim() || null,
        contactPerson: form.contactPerson.trim() || null,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        discord: form.discord.trim() || null,
        siret: form.siret.trim() || null,
        rateRange: form.rateRange.trim() || null,
        rating: form.rating ? Number(form.rating) : null,
        mediaKitUrl: form.mediaKitUrl.trim() || null,
        pastProjects: form.pastProjectsText
          .split(/[,;]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        ownerName: form.ownerName.trim() || null,
        notes: form.notes.trim() || null,
      };

      const url = editingVendor
        ? `/api/vendors/${editingVendor.id}`
        : "/api/vendors";
      const res = await fetch(url, {
        method: editingVendor ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        vendor?: SerializedVendor;
        error?: string;
      };
      if (!res.ok || !json.vendor) {
        showToast(json.error ?? "Erreur lors de l'enregistrement.", "error");
        return;
      }
      showToast(
        editingVendor
          ? `Fiche « ${json.vendor.name} » mise à jour.`
          : `Contact « ${json.vendor.name} » ajouté à l'annuaire.`
      );
      setModalOpen(false);
      await loadVendors();
      setSelectedId(json.vendor.id);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/vendors/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(json.error ?? "Suppression impossible.", "error");
        return;
      }
      showToast(`« ${deleteTarget.name} » retiré de l'annuaire.`);
      setDeleteTarget(null);
      await loadVendors();
    } finally {
      setDeleting(false);
    }
  }

  async function handleAddToActiveProject(vendor: SerializedVendor) {
    if (!activeProject) {
      showToast("Sélectionnez un projet actif dans la barre latérale.", "error");
      return;
    }
    setAddingToProjectId(vendor.id);
    try {
      const res = await fetch(`/api/projects/${activeProject.id}/talents`, {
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
          deliverable:
            vendor.specialty ||
            (vendor.contactType === "INFLUENCE"
              ? "Activation influence (à préciser)"
              : "Prestation (à préciser)"),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        driveWarning?: string | null;
      };
      if (!res.ok) {
        showToast(
          json.error ?? "Impossible d'ajouter ce contact au projet actif.",
          "error"
        );
        return;
      }
      showToast(
        `${vendor.name} ajouté à la Pipeline de ${activeProject.nomJeu} !`
      );
    } finally {
      setAddingToProjectId(null);
    }
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--go-text)]">
              Annuaire &amp; Coffre URSSAF
            </h1>
            <Badge
              tone="primary"
              icon={<BookUser className="h-3 w-3" aria-hidden="true" />}
            >
              {vendors.length} contact{vendors.length > 1 ? "s" : ""}
            </Badge>
            <Badge
              tone="success"
              icon={<ShieldCheck className="h-3 w-3" aria-hidden="true" />}
            >
              {counts.URSSAF_OK} URSSAF valide{counts.URSSAF_OK > 1 ? "s" : ""}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--go-muted)]">
            Influenceurs, créateurs UEFN, prestataires validés, Media Kits Drive
            et suivi des attestations URSSAF (6 mois).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            loading={importing}
            onClick={() => void handleImportFromDrive()}
            data-testid="directory-import-drive-btn"
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Importer depuis Drive
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={openCreateModal}
            data-testid="directory-create-btn"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Nouveau contact
          </Button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <Card padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "Tous", count: counts.ALL },
                { id: "INFLUENCE", label: "Influenceurs", count: counts.INFLUENCE },
                { id: "UEFN", label: "Créateurs UEFN", count: counts.UEFN },
                { id: "PRESTA", label: "Prestataires", count: counts.PRESTA },
              ] as const
            ).map((tab) => {
              const active = filterType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[var(--go-primary-solid)] text-white"
                      : "bg-[var(--go-surface-subtle)] text-[var(--go-text-secondary)] hover:bg-[var(--go-primary-container)] hover:text-[var(--go-primary-on-container)]"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-[var(--go-surface)] text-[var(--go-muted)]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}

            <label className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--go-muted)] select-none">
              <input
                type="checkbox"
                checked={urssafOnly}
                onChange={(e) => setUrssafOnly(e.target.checked)}
                className="accent-[var(--go-primary)]"
              />
              <span>URSSAF active uniquement</span>
            </label>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--go-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher nom, agence, spécialité..."
              className="w-full rounded-xl border border-[var(--go-border-strong)] bg-[var(--go-surface-subtle)] py-1.5 pr-3 pl-8 text-xs text-[var(--go-text)] placeholder:text-[var(--go-muted)] focus-visible:ring-2 focus-visible:ring-[var(--go-primary)] focus-visible:outline-none"
            />
          </div>
        </div>
      </Card>

      {/* Main Grid + Detail Sidebar */}
      {loading ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-8">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
          <div className="lg:col-span-4">
            <Skeleton className="h-80 w-full" />
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<BookUser className="h-6 w-6" />}
          title="Aucun contact dans cet onglet"
          description="Importez en 1 clic vos feuilles Drive (Annuaire prestataires, Listing Influence, Créateurs UEFN et Global Media Kits) ou créez une fiche manuellement."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="secondary"
                loading={importing}
                onClick={() => void handleImportFromDrive()}
              >
                Importer depuis Drive
              </Button>
              <Button variant="primary" onClick={openCreateModal}>
                Nouveau contact
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-12">
          {/* Cards Grid */}
          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-8">
            {filtered.map((v) => {
              const isSelected = selectedVendor?.id === v.id;
              return (
                <div
                  key={v.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedId(v.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(v.id);
                    }
                  }}
                  className={`cursor-pointer rounded-2xl border p-4 transition-all ${
                    isSelected
                      ? "border-[var(--go-primary)] bg-[var(--go-primary-container)]/35 shadow-sm"
                      : "border-[var(--go-border)] bg-[var(--go-surface)] hover:border-[var(--go-border-strong)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-[var(--go-text)]">
                        {v.name}
                      </h3>
                      <p className="mt-0.5 truncate text-xs text-[var(--go-muted)]">
                        {v.specialty || v.agency || "Contact agence"}
                      </p>
                    </div>
                    <Badge tone="neutral">{TYPE_LABELS[v.contactType]}</Badge>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-[var(--go-text)]">
                      {v.rateRange || "Tarif sur devis"}
                    </span>
                    {v.rating ? (
                      <span
                        className="inline-flex items-center gap-0.5 text-amber-500"
                        title={`Note relation : ${v.rating}/5`}
                      >
                        {Array.from({ length: v.rating }).map((_, idx) => (
                          <Star
                            key={idx}
                            className="h-3 w-3 fill-current"
                            aria-hidden="true"
                          />
                        ))}
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--go-border)] pt-2.5">
                    {renderVigilanceBadge(v.vigilanceStatus)}
                    {activeProject && (
                      <Button
                        variant="tonal"
                        size="sm"
                        loading={addingToProjectId === v.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleAddToActiveProject(v);
                        }}
                        icon={<UserPlus className="h-3 w-3" />}
                      >
                        + Projet actif
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Detail Panel */}
          {selectedVendor && (
            <Card padding="md" className="space-y-4 lg:sticky lg:top-4 lg:col-span-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Badge tone="primary" className="mb-1.5">
                    {TYPE_LABELS[selectedVendor.contactType]}
                  </Badge>
                  <h2 className="text-base font-bold text-[var(--go-text)]">
                    {selectedVendor.name}
                  </h2>
                  {selectedVendor.specialty && (
                    <p className="text-xs text-[var(--go-muted)]">
                      {selectedVendor.specialty}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openEditModal(selectedVendor)}
                    icon={<Pencil className="h-3.5 w-3.5" />}
                  >
                    Éditer
                  </Button>
                  {isAdmin && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteTarget(selectedVendor)}
                      icon={<Trash2 className="h-3.5 w-3.5 text-rose-500" />}
                    >
                      <span className="sr-only">Supprimer</span>
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-2 border-t border-[var(--go-border)] pt-3 text-xs">
                {selectedVendor.agency && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--go-muted)]">Agence</span>
                    <span className="text-right font-medium text-[var(--go-text)]">
                      {selectedVendor.agency}
                    </span>
                  </div>
                )}
                {selectedVendor.contactPerson && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--go-muted)]">Interlocuteur</span>
                    <span className="text-right font-medium text-[var(--go-text)]">
                      {selectedVendor.contactPerson}
                    </span>
                  </div>
                )}
                {selectedVendor.email && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--go-muted)]">Email</span>
                    <a
                      href={`mailto:${selectedVendor.email}`}
                      className="truncate text-right font-mono text-[var(--go-primary)] hover:underline"
                    >
                      {selectedVendor.email}
                    </a>
                  </div>
                )}
                {selectedVendor.phone && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--go-muted)]">Téléphone</span>
                    <span className="text-right font-mono text-[var(--go-text)]">
                      {selectedVendor.phone}
                    </span>
                  </div>
                )}
                {selectedVendor.discord && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--go-muted)]">Discord</span>
                    <span className="text-right font-mono text-[var(--go-text)]">
                      {selectedVendor.discord}
                    </span>
                  </div>
                )}
                {selectedVendor.rateRange && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--go-muted)]">Tarifs</span>
                    <span className="text-right font-mono font-semibold text-[var(--go-text)]">
                      {selectedVendor.rateRange}
                    </span>
                  </div>
                )}
                {selectedVendor.ownerName && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--go-muted)]">Référent GO</span>
                    <span className="text-right font-medium text-[var(--go-text)]">
                      {selectedVendor.ownerName}
                    </span>
                  </div>
                )}
              </div>

              {/* URSSAF Box */}
              <div className="space-y-1.5 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--go-text)]">
                    Coffre URSSAF (6 mois)
                  </span>
                  {renderVigilanceBadge(selectedVendor.vigilanceStatus)}
                </div>
                <p className="text-[11px] text-[var(--go-muted)]">
                  {selectedVendor.vigilanceValidUntil
                    ? `Valide jusqu'au ${new Date(selectedVendor.vigilanceValidUntil).toLocaleDateString("fr-FR")}`
                    : "Aucune attestation déposée — rappel automatique pour toute facture > 3 000 € HT."}
                </p>
                {selectedVendor.vigilanceDriveFileId && (
                  <a
                    href={`https://drive.google.com/file/d/${selectedVendor.vigilanceDriveFileId}/view`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--go-primary)] hover:underline"
                  >
                    Ouvrir l&apos;attestation PDF
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {/* Media Kit Drive */}
              {selectedVendor.mediaKitUrl && (
                <a
                  href={selectedVendor.mediaKitUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--go-border)] bg-[var(--go-surface-subtle)] p-3 text-xs transition-colors hover:border-[var(--go-primary)]"
                >
                  <span className="inline-flex items-center gap-2 font-semibold text-[var(--go-text)]">
                    <FolderOpen className="h-4 w-4 text-[var(--go-primary)]" />
                    Ouvrir le Media Kit Drive
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--go-muted)]" />
                </a>
              )}

              {/* Past Projects */}
              {selectedVendor.pastProjects.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold text-[var(--go-text)]">
                    Projets réalisés chez GO
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedVendor.pastProjects.map((p) => (
                      <Badge key={p} tone="neutral">
                        {p}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Notes */}
              {selectedVendor.notes && (
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-[var(--go-text)]">
                    Note interne
                  </p>
                  <p className="leading-relaxed text-[var(--go-muted)]">
                    {selectedVendor.notes}
                  </p>
                </div>
              )}

              {/* Quick CTA into Active Project Pipeline */}
              {activeProject && (
                <div className="space-y-2 border-t border-[var(--go-border)] pt-3">
                  <Button
                    variant="primary"
                    size="md"
                    className="w-full"
                    loading={addingToProjectId === selectedVendor.id}
                    onClick={() => void handleAddToActiveProject(selectedVendor)}
                    icon={<UserPlus className="h-4 w-4" />}
                  >
                    Ajouter à {activeProject.nomJeu}
                  </Button>
                  <button
                    type="button"
                    onClick={() => router.push("/talents")}
                    className="w-full text-center text-xs font-medium text-[var(--go-primary)] hover:underline"
                  >
                    Ouvrir la Pipeline Talents &amp; Prod →
                  </button>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        ariaLabel={editingVendor ? `Modifier ${editingVendor.name}` : "Nouveau contact annuaire"}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--go-border)] pb-3">
            <h2 className="text-base font-bold text-[var(--go-text)]">
              {editingVendor
                ? `Modifier « ${editingVendor.name} »`
                : "Nouveau contact annuaire"}
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setModalOpen(false)}
            >
              Fermer
            </Button>
          </div>
          <form onSubmit={(e) => void handleSaveForm(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Nom / Pseudo *"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="ex : Michou, Vysena Studios..."
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--go-text-secondary)]">
                  Catégorie
                </label>
                <select
                  value={form.contactType}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      contactType: e.target.value as VendorContactType,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-2 text-xs text-[var(--go-text)]"
                >
                  <option value="INFLUENCE">Influenceur / Talent</option>
                  <option value="UEFN">Créateur UEFN / Fortnite</option>
                  <option value="PRESTA">Prestataire Production</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Spécialité"
                value={form.specialty}
                onChange={(e) =>
                  setForm((p) => ({ ...p, specialty: e.target.value }))
                }
                placeholder="ex : Mapping Fortnite, YouTube & TikTok..."
              />
              <Input
                label="Agence / Structure"
                value={form.agency}
                onChange={(e) =>
                  setForm((p) => ({ ...p, agency: e.target.value }))
                }
                placeholder="ex : Bump, Michoucorp, Indépendant"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Email"
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm((p) => ({ ...p, email: e.target.value }))
                }
              />
              <Input
                label="Téléphone"
                value={form.phone}
                onChange={(e) =>
                  setForm((p) => ({ ...p, phone: e.target.value }))
                }
              />
              <Input
                label="Discord"
                value={form.discord}
                onChange={(e) =>
                  setForm((p) => ({ ...p, discord: e.target.value }))
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Fourchette tarifaire"
                value={form.rateRange}
                onChange={(e) =>
                  setForm((p) => ({ ...p, rateRange: e.target.value }))
                }
                placeholder="ex : 10 K€ – 20 K€"
              />
              <Input
                label="Interlocuteur agence"
                value={form.contactPerson}
                onChange={(e) =>
                  setForm((p) => ({ ...p, contactPerson: e.target.value }))
                }
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--go-text-secondary)]">
                  Note relation (1–5)
                </label>
                <select
                  value={form.rating}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, rating: e.target.value }))
                  }
                  className="w-full rounded-lg border border-[var(--go-border-strong)] bg-[var(--go-surface)] px-3 py-2 text-xs text-[var(--go-text)]"
                >
                  <option value="">Non noté</option>
                  <option value="5">★★★★★ (5/5)</option>
                  <option value="4">★★★★ (4/5)</option>
                  <option value="3">★★★ (3/5)</option>
                  <option value="2">★★ (2/5)</option>
                  <option value="1">★ (1/5)</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Référent GO"
                value={form.ownerName}
                onChange={(e) =>
                  setForm((p) => ({ ...p, ownerName: e.target.value }))
                }
                placeholder="ex : Hugo, Guillaume..."
              />
              <Input
                label="Lien Media Kit Drive"
                value={form.mediaKitUrl}
                onChange={(e) =>
                  setForm((p) => ({ ...p, mediaKitUrl: e.target.value }))
                }
                placeholder="https://drive.google.com/drive/folders/..."
              />
            </div>

            <Input
              label="Projets déjà faits chez GO (séparés par virgule)"
              value={form.pastProjectsText}
              onChange={(e) =>
                setForm((p) => ({ ...p, pastProjectsText: e.target.value }))
              }
              placeholder="ex : Caisse d'Épargne, Deliveroo CDM..."
            />

            <Textarea
              label="Notes internes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setModalOpen(false)}
              >
                Annuler
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {editingVendor ? "Enregistrer" : "Créer le contact"}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirmed()}
        loading={deleting}
        tone="danger"
        title={`Supprimer « ${deleteTarget?.name ?? ""} » ?`}
        description="Cette fiche sera retirée de l'annuaire. Les projets existants conserveront le nom du talent dans leur pipeline."
        confirmLabel="Supprimer"
      />
    </div>
  );
}
