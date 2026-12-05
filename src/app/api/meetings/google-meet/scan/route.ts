import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api-error";
import {
  buildVisibleProjectsWhere,
  requireWorkspaceUser,
} from "@/lib/auth/session";
import { getGoogleGateway } from "@/lib/container";
import { scanGoogleMeetFolder } from "@/lib/meetings/google-meet-service";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const currentUser = await requireWorkspaceUser(prisma);
    const gateway = await getGoogleGateway(undefined, prisma, currentUser?.id);

    const visibleProjects = await prisma.project.findMany({
      where: {
        ...buildVisibleProjectsWhere(currentUser),
        isArchived: false,
      },
      select: {
        id: true,
        codeProjet: true,
        client: true,
        nomJeu: true,
      },
      orderBy: [{ isSandbox: "desc" }, { createdAt: "asc" }],
    });

    const scan = await scanGoogleMeetFolder({
      prisma,
      drive: gateway.drive,
      projects: visibleProjects,
    });

    return NextResponse.json({
      ...scan,
      projects: visibleProjects.map((p) => ({
        id: p.id,
        codeProjet: p.codeProjet,
        client: p.client,
        nomJeu: p.nomJeu,
        label: `${p.client} — ${p.nomJeu} (CP ${p.codeProjet})`,
      })),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
