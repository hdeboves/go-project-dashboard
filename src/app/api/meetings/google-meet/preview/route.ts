import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, requireWorkspaceUser } from "@/lib/auth/session";
import { getGeminiClient, getGoogleGateway } from "@/lib/container";
import { previewGoogleMeetDoc } from "@/lib/meetings/google-meet-service";
import { prisma } from "@/lib/prisma";

const PreviewMeetSchema = z.object({
  docId: z.string().trim().min(1),
  title: z.string().trim().optional(),
  projectId: z.string().trim().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const currentUser = await requireWorkspaceUser(prisma);
    const body = PreviewMeetSchema.parse(await req.json());

    let projectContext:
      | { codeProjet: string; client: string; nomJeu: string }
      | undefined;

    if (body.projectId) {
      await assertProjectAccess(prisma, body.projectId, currentUser, "VIEW");
      const proj = await prisma.project.findUnique({
        where: { id: body.projectId },
        select: { codeProjet: true, client: true, nomJeu: true },
      });
      if (proj) projectContext = proj;
    }

    const gateway = await getGoogleGateway(
      body.projectId ?? undefined,
      prisma,
      currentUser?.id
    );

    let gemini = null;
    try {
      gemini = await getGeminiClient(prisma);
    } catch {
      // Heuristic fallback will handle extraction if Gemini key is absent
      gemini = null;
    }

    const preview = await previewGoogleMeetDoc({
      gateway,
      gemini,
      docId: body.docId,
      fallbackTitle: body.title,
      projectContext,
    });

    return NextResponse.json({ preview });
  } catch (err) {
    return toErrorResponse(err);
  }
}
