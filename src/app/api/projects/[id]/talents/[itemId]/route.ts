import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, getCurrentUser } from "@/lib/auth/session";
import { AppHttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  PIPELINE_ITEM_TYPES,
  PIPELINE_STAGES,
  updatePipelineItem,
} from "@/lib/talents/pipeline-service";

const UpdatePipelineItemSchema = z.object({
  name: z.string().trim().min(1).optional(),
  itemType: z.enum(PIPELINE_ITEM_TYPES).optional(),
  agency: z.string().trim().optional().nullable(),
  platform: z.string().trim().optional().nullable(),
  deliverable: z.string().trim().optional(),
  stage: z.enum(PIPELINE_STAGES).optional(),
  shootDate: z.string().trim().optional().nullable(),
  publishDate: z.string().trim().optional().nullable(),
  feeHt: z.number().finite().min(0).optional(),
  contractSigned: z.boolean().optional(),
  sparkCode: z.string().trim().optional().nullable(),
  contentUrl: z.string().trim().optional().nullable(),
  budgetLineId: z.string().trim().optional().nullable(),
  invoiceId: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; itemId: string }> }
) {
  try {
    const { id: projectId, itemId } = await context.params;
    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, projectId, currentUser, "EDIT");

    const body = UpdatePipelineItemSchema.parse(await req.json());
    const item = await updatePipelineItem({
      prisma,
      projectId,
      itemId,
      input: body,
      actor: currentUser?.email ?? "user",
    });

    return NextResponse.json({ ok: true, item });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string; itemId: string }> }
) {
  try {
    const { id: projectId, itemId } = await context.params;
    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, projectId, currentUser, "EDIT");

    const existing = await prisma.talentPipelineItem.findFirst({
      where: { id: itemId, projectId },
    });
    if (!existing) {
      throw new AppHttpError(404, "PIPELINE_ITEM_NOT_FOUND", "Élément introuvable.");
    }

    await prisma.talentPipelineItem.delete({ where: { id: existing.id } });

    await prisma.auditLog.create({
      data: {
        projectId,
        actor: currentUser?.email ?? "user",
        action: "PIPELINE_ITEM_DELETED",
        targetType: "TALENT_PIPELINE",
        targetId: existing.id,
        detailsJson: JSON.stringify({ name: existing.name }),
      },
    });

    return NextResponse.json({ ok: true, deletedId: existing.id });
  } catch (err) {
    return toErrorResponse(err);
  }
}
