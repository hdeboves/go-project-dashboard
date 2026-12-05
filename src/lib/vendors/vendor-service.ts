import type { PrismaClient, Vendor } from "@prisma/client";
import { AppHttpError } from "@/lib/errors";

export const VIGILANCE_VALIDITY_MONTHS = 6;

export const VENDOR_CONTACT_TYPES = ["INFLUENCE", "UEFN", "PRESTA"] as const;
export type VendorContactType = (typeof VENDOR_CONTACT_TYPES)[number];

export type VigilanceStatus =
  | "VALID"
  | "EXPIRING_SOON"
  | "EXPIRED"
  | "MISSING";

export interface SerializedVendor {
  id: string;
  name: string;
  normalizedName: string;
  contactType: VendorContactType;
  specialty: string | null;
  agency: string | null;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  discord: string | null;
  siret: string | null;
  category: string | null;
  rateRange: string | null;
  rating: number | null;
  mediaKitDriveId: string | null;
  mediaKitUrl: string | null;
  pastProjects: string[];
  ownerName: string | null;
  notes: string | null;
  sourceSheet: string | null;
  vigilanceDriveFileId: string | null;
  vigilanceFilename: string | null;
  vigilanceUploadedAt: string | null;
  vigilanceValidUntil: string | null;
  vigilanceStatus: VigilanceStatus;
  createdAt: string;
  updatedAt: string;
}

export function normalizeVendorKey(name: string | null | undefined): string {
  return (name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function normalizeContactType(
  raw: string | null | undefined
): VendorContactType {
  const upper = (raw ?? "").trim().toUpperCase();
  if (upper === "INFLUENCE" || upper === "INFLUENCEUR" || upper === "TALENT") {
    return "INFLUENCE";
  }
  if (upper === "UEFN" || upper === "MAPPEUR" || upper === "FORTNITE") {
    return "UEFN";
  }
  return "PRESTA";
}

export function computeVigilanceStatus(
  expiresAt: Date | null | undefined,
  nowMs = Date.now()
): VigilanceStatus {
  if (!expiresAt) return "MISSING";
  const validUntilMs = expiresAt.getTime();
  const thirtyDaysMs = 30 * 86_400_000;
  if (validUntilMs < nowMs) return "EXPIRED";
  if (validUntilMs - nowMs <= thirtyDaysMs) return "EXPIRING_SOON";
  return "VALID";
}

function parsePastProjects(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((s) => String(s).trim())
        .filter(Boolean);
    }
  } catch {
    // ignore malformed json
  }
  return [];
}

export function serializeVendor(
  v: Vendor,
  nowMs = Date.now()
): SerializedVendor {
  return {
    id: v.id,
    name: v.name,
    normalizedName: v.normalizedName,
    contactType: normalizeContactType(v.contactType),
    specialty: v.specialty ?? v.category ?? null,
    agency: v.agency ?? null,
    contactPerson: v.contactPerson ?? null,
    email: v.email ?? null,
    phone: v.phone ?? null,
    discord: v.discord ?? null,
    siret: v.siret ?? null,
    category: v.category ?? null,
    rateRange: v.rateRange ?? null,
    rating: typeof v.rating === "number" ? v.rating : null,
    mediaKitDriveId: v.mediaKitDriveId ?? null,
    mediaKitUrl:
      v.mediaKitUrl ??
      (v.mediaKitDriveId
        ? `https://drive.google.com/drive/folders/${v.mediaKitDriveId}`
        : null),
    pastProjects: parsePastProjects(v.pastProjectsJson),
    ownerName: v.ownerName ?? null,
    notes: v.notes ?? null,
    sourceSheet: v.sourceSheet ?? null,
    vigilanceDriveFileId: v.vigilanceDriveFileId ?? null,
    vigilanceFilename: v.vigilanceFilename ?? null,
    vigilanceUploadedAt: v.vigilanceIssuedAt?.toISOString() ?? null,
    vigilanceValidUntil: v.vigilanceExpiresAt?.toISOString() ?? null,
    vigilanceStatus: computeVigilanceStatus(v.vigilanceExpiresAt, nowMs),
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
  };
}

export async function findValidVendorVigilance(
  prisma: PrismaClient,
  vendorName: string | null | undefined
): Promise<{
  vendorId: string;
  vigilanceDriveFileId: string;
  vigilanceFilename: string;
  vigilanceExpiresAt: Date;
} | null> {
  const key = normalizeVendorKey(vendorName);
  if (!key || key.length < 2) return null;

  const vendor = await prisma.vendor.findUnique({
    where: { normalizedName: key },
  });
  if (
    !vendor ||
    !vendor.vigilanceDriveFileId ||
    !vendor.vigilanceExpiresAt ||
    vendor.vigilanceExpiresAt <= new Date()
  ) {
    return null;
  }
  return {
    vendorId: vendor.id,
    vigilanceDriveFileId: vendor.vigilanceDriveFileId,
    vigilanceFilename:
      vendor.vigilanceFilename ?? `AttestationVigilance_${vendor.name}.pdf`,
    vigilanceExpiresAt: vendor.vigilanceExpiresAt,
  };
}

export async function recordVendorVigilance(
  prisma: PrismaClient,
  params: {
    vendorName: string;
    driveFileId: string;
    filename: string;
    issuedAt?: Date;
  }
): Promise<void> {
  const cleanName = params.vendorName.trim();
  const key = normalizeVendorKey(cleanName);
  if (!key || key.length < 2) return;

  const issuedAt = params.issuedAt ?? new Date();
  const expiresAt = new Date(issuedAt);
  expiresAt.setMonth(expiresAt.getMonth() + VIGILANCE_VALIDITY_MONTHS);

  await prisma.vendor.upsert({
    where: { normalizedName: key },
    update: {
      name: cleanName,
      vigilanceDriveFileId: params.driveFileId,
      vigilanceFilename: params.filename,
      vigilanceIssuedAt: issuedAt,
      vigilanceExpiresAt: expiresAt,
    },
    create: {
      name: cleanName,
      normalizedName: key,
      vigilanceDriveFileId: params.driveFileId,
      vigilanceFilename: params.filename,
      vigilanceIssuedAt: issuedAt,
      vigilanceExpiresAt: expiresAt,
    },
  });
}

export interface UpsertVendorInput {
  name: string;
  contactType?: VendorContactType;
  specialty?: string | null;
  agency?: string | null;
  contactPerson?: string | null;
  email?: string | null;
  phone?: string | null;
  discord?: string | null;
  siret?: string | null;
  rateRange?: string | null;
  rating?: number | null;
  mediaKitDriveId?: string | null;
  mediaKitUrl?: string | null;
  pastProjects?: string[];
  ownerName?: string | null;
  notes?: string | null;
}

export async function createDirectoryVendor(
  prisma: PrismaClient,
  input: UpsertVendorInput,
  actor = "user"
): Promise<SerializedVendor> {
  const cleanName = input.name.trim();
  const key = normalizeVendorKey(cleanName);
  if (key.length < 2) {
    throw new AppHttpError(
      400,
      "VENDOR_NAME_INVALID",
      "Le nom du contact doit contenir au moins 2 caractères."
    );
  }

  const existing = await prisma.vendor.findUnique({
    where: { normalizedName: key },
  });
  if (existing) {
    throw new AppHttpError(
      409,
      "VENDOR_ALREADY_EXISTS",
      `Un contact nommé « ${existing.name} » existe déjà dans l'annuaire.`
    );
  }

  const contactType = normalizeContactType(input.contactType);
  const pastProjects = (input.pastProjects ?? [])
    .map((s) => s.trim())
    .filter(Boolean);

  const created = await prisma.vendor.create({
    data: {
      name: cleanName,
      normalizedName: key,
      contactType,
      specialty: input.specialty?.trim() || null,
      category: input.specialty?.trim() || null,
      agency: input.agency?.trim() || null,
      contactPerson: input.contactPerson?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      discord: input.discord?.trim() || null,
      siret: input.siret?.trim() || null,
      rateRange: input.rateRange?.trim() || null,
      rating:
        typeof input.rating === "number" &&
        input.rating >= 1 &&
        input.rating <= 5
          ? Math.round(input.rating)
          : null,
      mediaKitDriveId: input.mediaKitDriveId?.trim() || null,
      mediaKitUrl: input.mediaKitUrl?.trim() || null,
      pastProjectsJson: JSON.stringify(pastProjects),
      ownerName: input.ownerName?.trim() || null,
      notes: input.notes?.trim() || null,
      sourceSheet: "MANUAL",
    },
  });

  await prisma.auditLog.create({
    data: {
      actor,
      action: "VENDOR_CREATED",
      targetType: "VENDOR",
      targetId: created.id,
      detailsJson: JSON.stringify({
        name: created.name,
        contactType: created.contactType,
      }),
    },
  });

  return serializeVendor(created);
}

export async function updateDirectoryVendor(
  prisma: PrismaClient,
  vendorId: string,
  input: Partial<UpsertVendorInput>,
  actor = "user"
): Promise<SerializedVendor> {
  const existing = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!existing) {
    throw new AppHttpError(404, "VENDOR_NOT_FOUND", "Contact introuvable.");
  }

  let nextName = existing.name;
  let nextKey = existing.normalizedName;
  if (input.name !== undefined) {
    const clean = input.name.trim();
    const key = normalizeVendorKey(clean);
    if (key.length < 2) {
      throw new AppHttpError(
        400,
        "VENDOR_NAME_INVALID",
        "Le nom du contact doit contenir au moins 2 caractères."
      );
    }
    if (key !== existing.normalizedName) {
      const collision = await prisma.vendor.findUnique({
        where: { normalizedName: key },
      });
      if (collision) {
        throw new AppHttpError(
          409,
          "VENDOR_ALREADY_EXISTS",
          `Un autre contact nommé « ${collision.name} » existe déjà.`
        );
      }
    }
    nextName = clean;
    nextKey = key;
  }

  const updated = await prisma.vendor.update({
    where: { id: vendorId },
    data: {
      name: nextName,
      normalizedName: nextKey,
      ...(input.contactType !== undefined
        ? { contactType: normalizeContactType(input.contactType) }
        : {}),
      ...(input.specialty !== undefined
        ? {
            specialty: input.specialty?.trim() || null,
            category: input.specialty?.trim() || null,
          }
        : {}),
      ...(input.agency !== undefined
        ? { agency: input.agency?.trim() || null }
        : {}),
      ...(input.contactPerson !== undefined
        ? { contactPerson: input.contactPerson?.trim() || null }
        : {}),
      ...(input.email !== undefined
        ? { email: input.email?.trim() || null }
        : {}),
      ...(input.phone !== undefined
        ? { phone: input.phone?.trim() || null }
        : {}),
      ...(input.discord !== undefined
        ? { discord: input.discord?.trim() || null }
        : {}),
      ...(input.siret !== undefined
        ? { siret: input.siret?.trim() || null }
        : {}),
      ...(input.rateRange !== undefined
        ? { rateRange: input.rateRange?.trim() || null }
        : {}),
      ...(input.rating !== undefined
        ? {
            rating:
              input.rating !== null &&
              input.rating >= 1 &&
              input.rating <= 5
                ? Math.round(input.rating)
                : null,
          }
        : {}),
      ...(input.mediaKitDriveId !== undefined
        ? { mediaKitDriveId: input.mediaKitDriveId?.trim() || null }
        : {}),
      ...(input.mediaKitUrl !== undefined
        ? { mediaKitUrl: input.mediaKitUrl?.trim() || null }
        : {}),
      ...(input.pastProjects !== undefined
        ? {
            pastProjectsJson: JSON.stringify(
              input.pastProjects.map((s) => s.trim()).filter(Boolean)
            ),
          }
        : {}),
      ...(input.ownerName !== undefined
        ? { ownerName: input.ownerName?.trim() || null }
        : {}),
      ...(input.notes !== undefined
        ? { notes: input.notes?.trim() || null }
        : {}),
    },
  });

  await prisma.auditLog.create({
    data: {
      actor,
      action: "VENDOR_UPDATED",
      targetType: "VENDOR",
      targetId: updated.id,
      detailsJson: JSON.stringify({
        name: updated.name,
        contactType: updated.contactType,
      }),
    },
  });

  return serializeVendor(updated);
}
