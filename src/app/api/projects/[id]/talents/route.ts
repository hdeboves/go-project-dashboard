import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, getCurrentUser } from "@/lib/auth/session";
import { getGoogleGateway } from "@/lib/container";
import { provisionTalentFolders } from "@/lib/drive/tree-service";
import { AppHttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  PIPELINE_ITEM_TYPES,
  PIPELINE_STAGES,
  createPipelineItem,
  listProjectPipeline,
} from "@/lib/talents/pipeline-service";

const LegacyTalentSchema = z.object({
  talentName: z.string().trim().min(1),
});

const CreatePipelineItemSchema = z.object({
  name: z.string().trim().min(1),
  vendorId: z.string().trim().optional().nullable(),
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
  notes: z.string().trim().optional().nullable(),
  provisionDriveFolder: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, id, currentUser, "VIEW");

    const [summary, budgetLines] = await Promise.all([
      listProjectPipeline(prisma, id),
      prisma.budgetLine.findMany({
        where: { projectId: id },
        select: {
          id: true,
          category: true,
          objet: true,
          preOpTotalHt: true,
          postOpTotalHt: true,
        },
        orderBy: [{ sheetRowIndex: "asc" }, { createdAt: "asc" }],
      }),
    ]);

    return NextResponse.json({
      ...summary,
      budgetLines,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, id, currentUser, "EDIT");

    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const raw = (await req.json()) as Record<string, unknown>;

    // Backwards-compatible legacy payload: { talentName }
    if (typeof raw.talentName === "string" && typeof raw.name !== "string") {
      const legacy = LegacyTalentSchema.parse(raw);
      const gateway = await getGoogleGateway(id, prisma, currentUser?.id);
      const result = await provisionTalentFolders(
        prisma,
        gateway.drive,
        id,
        legacy.talentName
      );
      return NextResponse.json(
        {
          ok: true,
          talentName: result.talentName,
          slug: result.slug,
          createdNodes: result.createdNodes,
        },
        { status: 201 }
      );
    }

    const body = CreatePipelineItemSchema.parse(raw);
    let gateway = null;
    if (body.provisionDriveFolder !== false) {
      try {
        gateway = await getGoogleGateway(id, prisma, currentUser?.id);
      } catch {
        // Non-blocking if user hasn't connected Google Workspace yet
        gateway = null;
      }
    }

    const created = await createPipelineItem({
      prisma,
      projectId: id,
      gateway,
      input: body,
      actor: currentUser?.email ?? "user",
    });

    return NextResponse.json(
      {
        ok: true,
        item: created.item,
        driveWarning: created.driveWarning,
      },
      { status: 201 }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
