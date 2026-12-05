import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toErrorResponse } from "@/lib/api-error";
import { requireAdmin, requireWorkspaceUser } from "@/lib/auth/session";
import { AppHttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  VENDOR_CONTACT_TYPES,
  updateDirectoryVendor,
} from "@/lib/vendors/vendor-service";

const UpdateVendorSchema = z.object({
  name: z.string().trim().min(2).optional(),
  contactType: z.enum(VENDOR_CONTACT_TYPES).optional(),
  specialty: z.string().trim().optional().nullable(),
  agency: z.string().trim().optional().nullable(),
  contactPerson: z.string().trim().optional().nullable(),
  email: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  discord: z.string().trim().optional().nullable(),
  siret: z.string().trim().optional().nullable(),
  rateRange: z.string().trim().optional().nullable(),
  rating: z.number().int().min(1).max(5).optional().nullable(),
  mediaKitDriveId: z.string().trim().optional().nullable(),
  mediaKitUrl: z.string().trim().optional().nullable(),
  pastProjects: z.array(z.string()).optional(),
  ownerName: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ vendorId: string }> }
) {
  try {
    const { vendorId } = await context.params;
    const currentUser = await requireWorkspaceUser(prisma);
    const body = UpdateVendorSchema.parse(await req.json());
    const vendor = await updateDirectoryVendor(
      prisma,
      vendorId,
      body,
      currentUser?.email ?? "user"
    );
    return NextResponse.json({ ok: true, vendor });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ vendorId: string }> }
) {
  try {
    const { vendorId } = await context.params;
    const admin = await requireAdmin(prisma);
    const existing = await prisma.vendor.findUnique({ where: { id: vendorId } });
    if (!existing) {
      throw new AppHttpError(404, "VENDOR_NOT_FOUND", "Contact introuvable.");
    }
    await prisma.vendor.delete({ where: { id: vendorId } });
    await prisma.auditLog.create({
      data: {
        actor: admin.email,
        action: "VENDOR_DELETED",
        targetType: "VENDOR",
        targetId: vendorId,
        detailsJson: JSON.stringify({ name: existing.name }),
      },
    });
    return NextResponse.json({ ok: true, deletedId: vendorId });
  } catch (err) {
    return toErrorResponse(err);
  }
}
