import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, requireWorkspaceUser } from "@/lib/auth/session";
import { getGoogleGateway } from "@/lib/container";
import { prisma } from "@/lib/prisma";
import { generateBriefDocForPipelineItem } from "@/lib/talents/pipeline-service";

const BriefSchema = z.object({
  briefKind: z.enum(["INFLUENCE", "EVENT", "PRESTA"]).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string; itemId: string }> }
) {
  try {
    const { id: projectId, itemId } = await context.params;
    const currentUser = await requireWorkspaceUser(prisma);
    await assertProjectAccess(prisma, projectId, currentUser, "EDIT");

    const raw = await req.json().catch(() => ({}));
    const body = BriefSchema.parse(raw);
    const gateway = await getGoogleGateway(projectId, prisma, currentUser?.id);

    const result = await generateBriefDocForPipelineItem({
      prisma,
      gateway,
      projectId,
      itemId,
      briefKind: body.briefKind,
      actor: currentUser?.email ?? "user",
    });

    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
