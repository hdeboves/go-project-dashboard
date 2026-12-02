import { NextRequest, NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, getCurrentUser } from "@/lib/auth/session";
import { getGoogleGateway } from "@/lib/container";
import { getSyncPolicy, isRetroplanningNodeCode } from "@/lib/drive/sync-policy";
import { refreshProjectDriveDrift } from "@/lib/drive/sync-service";
import {
  normalizeLegacyDriveFolderNames,
  provisionProjectTree,
} from "@/lib/drive/tree-service";
import { AppHttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, id, currentUser, "VIEW");
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const refresh = req.nextUrl.searchParams.get("refresh") === "1";
    let drivePort: Awaited<ReturnType<typeof getGoogleGateway>>["drive"] | null =
      null;
    if (refresh) {
      const gateway = await getGoogleGateway(id);
      drivePort = gateway.drive;
      await refreshProjectDriveDrift(prisma, gateway.drive, id);
    }

    // Automatically migrate any legacy "00X..." folder names to "0X..." in DB and Google Drive
    const hasLegacyNames = await prisma.driveNode.findFirst({
      where: {
        projectId: id,
        isFolder: true,
        name: { startsWith: "00" },
      },
      select: { id: true },
    });
    if (hasLegacyNames) {
      if (!drivePort) {
        try {
          const gateway = await getGoogleGateway(id);
          drivePort = gateway.drive;
        } catch {
          drivePort = null;
        }
      }
      await normalizeLegacyDriveFolderNames(prisma, drivePort, id);
    }

    const nodes = await prisma.driveNode.findMany({
      where: { projectId: id },
      include: { syncStatus: true },
      orderBy: [{ code: "asc" }, { name: "asc" }],
    });

    const enriched = nodes.map((node) => {
      const policy = getSyncPolicy(node.code);
      return {
        ...node,
        policy,
        isRetroplanningLocked: isRetroplanningNodeCode(node.code),
      };
    });

    const driftCount = enriched.filter(
      (n) => !n.isRetroplanningLocked && n.syncStatus?.driftDetected
    ).length;

    return NextResponse.json({
      project,
      nodes: enriched,
      driftCount,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(
  _req: NextRequest,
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

    const gateway = await getGoogleGateway(id);
    const result = await provisionProjectTree(prisma, gateway.drive, id);

    await prisma.auditLog.create({
      data: {
        projectId: id,
        actor: "user",
        action: "DRIVE_TREE_PROVISIONED",
        targetType: "PROJECT",
        targetId: id,
        detailsJson: JSON.stringify({
          internalNodesCount: result.internalNodesCount,
          externalNodesCount: result.externalNodesCount,
        }),
      },
    });

    return NextResponse.json({
      ok: true,
      project: result.project,
      internalNodesCount: result.internalNodesCount,
      externalNodesCount: result.externalNodesCount,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
