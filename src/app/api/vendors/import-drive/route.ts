import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api-error";
import { requireWorkspaceUser } from "@/lib/auth/session";
import { getGoogleGateway } from "@/lib/container";
import { prisma } from "@/lib/prisma";
import { importVendorsFromDrive } from "@/lib/vendors/drive-import";

export async function POST() {
  try {
    const currentUser = await requireWorkspaceUser(prisma);
    const gateway = await getGoogleGateway(undefined, prisma, currentUser?.id);
    const result = await importVendorsFromDrive({
      prisma,
      gateway,
      actor: currentUser?.email ?? "user",
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return toErrorResponse(err);
  }
}
