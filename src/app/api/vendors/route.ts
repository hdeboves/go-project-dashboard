import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toErrorResponse } from "@/lib/api-error";
import { requireWorkspaceUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import {
  VENDOR_CONTACT_TYPES,
  createDirectoryVendor,
  serializeVendor,
} from "@/lib/vendors/vendor-service";

const CreateVendorSchema = z.object({
  name: z.string().trim().min(2),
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

export async function GET(req?: NextRequest) {
  try {
    await requireWorkspaceUser(prisma);
    const contactType = req?.nextUrl?.searchParams
      .get("contactType")
      ?.trim()
      .toUpperCase();
    const q = req?.nextUrl?.searchParams.get("q")?.trim().toLowerCase() ?? "";

    const rows = await prisma.vendor.findMany({
      where:
        contactType &&
        (contactType === "INFLUENCE" ||
          contactType === "UEFN" ||
          contactType === "PRESTA")
          ? { contactType }
          : undefined,
      orderBy: [{ rating: "desc" }, { name: "asc" }],
    });

    const nowMs = Date.now();
    let vendors = rows.map((v) => serializeVendor(v, nowMs));

    if (q) {
      vendors = vendors.filter((v) =>
        `${v.name} ${v.specialty ?? ""} ${v.agency ?? ""} ${v.contactPerson ?? ""} ${v.email ?? ""} ${v.discord ?? ""} ${v.ownerName ?? ""} ${v.pastProjects.join(" ")}`
          .toLowerCase()
          .includes(q)
      );
    }

    return NextResponse.json({ vendors });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await requireWorkspaceUser(prisma);
    const body = CreateVendorSchema.parse(await req.json());
    const vendor = await createDirectoryVendor(
      prisma,
      body,
      currentUser?.email ?? "user"
    );
    return NextResponse.json({ ok: true, vendor }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
