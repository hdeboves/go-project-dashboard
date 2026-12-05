import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, requireWorkspaceUser } from "@/lib/auth/session";
import { getGoogleGateway } from "@/lib/container";
import { importGoogleMeetNote } from "@/lib/meetings/google-meet-service";
import { prisma } from "@/lib/prisma";

const ImportMeetSchema = z.object({
  docId: z.string().trim().min(1),
  title: z.string().trim().min(1),
  meetingDate: z.string().optional().nullable(),
  participants: z.array(z.string()).optional(),
  summary: z.string().trim().min(1),
  keyDecisions: z.array(z.string()).optional(),
  actionItems: z
    .array(
      z.object({
        text: z.string().trim().min(1),
        owner: z.string().optional().nullable(),
        dueDate: z.string().optional().nullable(),
      })
    )
    .optional(),
  selectedActionIndexes: z.array(z.number().int().min(0)).optional(),
  rawTranscript: z.string().optional().nullable(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await context.params;
    const currentUser = await requireWorkspaceUser(prisma);
    await assertProjectAccess(prisma, projectId, currentUser, "EDIT");

    const body = ImportMeetSchema.parse(await req.json());
    const gateway = await getGoogleGateway(projectId, prisma, currentUser?.id);

    const result = await importGoogleMeetNote({
      prisma,
      gateway,
      projectId,
      actor: currentUser?.email ?? "user",
      currentUserId: currentUser?.id ?? null,
      input: body,
    });

    return NextResponse.json(
      {
        ok: true,
        meeting: result.ingested.meeting,
        savedToDrive: result.ingested.savedToDrive,
        driveWarning: result.ingested.driveWarning ?? null,
        createdTasksCount: result.createdTasksCount,
        createdTasks: result.createdTasks,
      },
      { status: 201 }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
