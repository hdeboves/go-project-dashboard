import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, getCurrentUser } from "@/lib/auth/session";
import { getGoogleGateway } from "@/lib/container";
import {
  InternalOnlySyncForbiddenError,
  getSyncPolicy,
  isRetroplanningNodeCode,
} from "@/lib/drive/sync-policy";
import { AppHttpError } from "@/lib/errors";
import {
  PROD_IMMUTABLE_IDS,
  PROTECTED_CONTAINER_IDS,
  SandboxViolationError,
} from "@/lib/google/sandbox-guard";
import { assertNoCpConflict } from "@/lib/isolation/cp-guard";
import { prisma } from "@/lib/prisma";

const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";

const DocsPostSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    folderCode: z.string().trim().optional(),
    folderId: z.string().trim().optional(),
    title: z.string().trim().min(1),
    paragraphs: z.array(z.string()).optional(),
    initialContent: z.string().optional(),
  }),
  z.object({
    action: z.literal("append"),
    documentId: z.string().trim().min(1),
    paragraphs: z.array(z.string()).min(1),
  }),
]);

function normalizeDriveCode(raw: string): string {
  return raw.trim().replace(/^0([1-9])(\.|$)/, "00$1$2");
}

async function verifyDocumentInProject(params: {
  projectId: string;
  documentId: string;
  driveInternalRootId: string | null;
  driveExternalRootId: string | null;
  getFileMetadata: (id: string) => Promise<{ parents?: string[] }>;
}): Promise<boolean> {
  const [dbNode, meetingNote] = await Promise.all([
    prisma.driveNode.findFirst({
      where: { projectId: params.projectId, driveFileId: params.documentId },
      select: { id: true },
    }),
    prisma.meetingNote.findFirst({
      where: { projectId: params.projectId, driveFileId: params.documentId },
      select: { id: true },
    }),
  ]);
  if (dbNode || meetingNote) return true;

  try {
    const meta = await params.getFileMetadata(params.documentId);
    const parents = meta.parents ?? [];
    if (parents.length === 0) return false;

    const projectFolders = await prisma.driveNode.findMany({
      where: {
        projectId: params.projectId,
        isFolder: true,
        driveFileId: { not: null },
      },
      select: { driveFileId: true },
    });
    const allowedParentIds = new Set<string>(
      projectFolders
        .map((f) => f.driveFileId)
        .filter((fid): fid is string => Boolean(fid))
    );
    if (params.driveInternalRootId) {
      allowedParentIds.add(params.driveInternalRootId);
    }
    if (params.driveExternalRootId) {
      allowedParentIds.add(params.driveExternalRootId);
    }
    return parents.some((p) => allowedParentIds.has(p));
  } catch {
    return false;
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, id, currentUser, "VIEW");

    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        id: true,
        driveInternalRootId: true,
        driveExternalRootId: true,
      },
    });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const documentId = req.nextUrl.searchParams.get("documentId")?.trim() || null;
    if (documentId) {
      const gateway = await getGoogleGateway(
        id,
        prisma,
        currentUser?.id ?? null
      );
      if (!gateway.docs) {
        throw new AppHttpError(
          500,
          "DOCS_ADAPTER_UNAVAILABLE",
          "Adaptateur Google Docs indisponible."
        );
      }

      const owned = await verifyDocumentInProject({
        projectId: id,
        documentId,
        driveInternalRootId: project.driveInternalRootId,
        driveExternalRootId: project.driveExternalRootId,
        getFileMetadata: (fid) => gateway.drive.getFileMetadata(fid),
      });
      if (!owned) {
        throw new AppHttpError(
          403,
          "DOC_FORBIDDEN",
          "Ce document n'appartient pas à ce projet."
        );
      }

      const preview = await gateway.docs.getDocumentSummary(documentId);
      return NextResponse.json({ ok: true, preview });
    }

    const rawFolderCode =
      req.nextUrl.searchParams.get("folderCode")?.trim() || null;
    const targetCodes = rawFolderCode
      ? [normalizeDriveCode(rawFolderCode)]
      : ["002.3", "003.1"];

    const folderNodes = await prisma.driveNode.findMany({
      where: {
        projectId: id,
        isFolder: true,
        code: { in: targetCodes },
      },
      orderBy: [{ code: "asc" }],
    });

    try {
      const foldersWithDriveId = folderNodes.filter((f) => Boolean(f.driveFileId));
      if (foldersWithDriveId.length > 0) {
        const gateway = await getGoogleGateway(
          id,
          prisma,
          currentUser?.id ?? null
        );
        const docs: Array<{
          id: string;
          name: string;
          folderCode: string;
          webViewLink: string;
          mimeType: string;
          modifiedTime: string | null;
          previewUrl: string;
        }> = [];
        const seen = new Set<string>();

        const childrenPerFolder = await Promise.all(
          foldersWithDriveId.map(async (folder) => ({
            folder,
            children: await gateway.drive.listChildren(folder.driveFileId!),
          }))
        );

        for (const { folder, children } of childrenPerFolder) {
          for (const child of children) {
            if (
              child.trashed ||
              child.mimeType !== GOOGLE_DOC_MIME ||
              !child.id ||
              seen.has(child.id)
            ) {
              continue;
            }
            seen.add(child.id);
            docs.push({
              id: child.id,
              name: child.name,
              folderCode: folder.code,
              webViewLink:
                child.webViewLink ||
                `https://docs.google.com/document/d/${child.id}/edit`,
              mimeType: child.mimeType,
              modifiedTime: child.modifiedTime ?? null,
              previewUrl: `/api/projects/${id}/docs?documentId=${encodeURIComponent(child.id)}`,
            });
          }
        }

        return NextResponse.json({
          ok: true,
          source: "drive" as const,
          folderCode: targetCodes.join(","),
          docs,
        });
      }
    } catch {
      // Fall back cleanly to DB records when Google OAuth is disconnected
    }

    const folderIds = folderNodes.map((f) => f.id);
    const [dbDocNodes, meetingNotes] = await Promise.all([
      prisma.driveNode.findMany({
        where: {
          projectId: id,
          isFolder: false,
          mimeType: GOOGLE_DOC_MIME,
          driveFileId: { not: null },
          ...(rawFolderCode
            ? {
                OR: [
                  ...(folderIds.length > 0
                    ? [{ parentNodeId: { in: folderIds } }]
                    : []),
                  ...targetCodes.map((c) => ({ code: { startsWith: `${c}.` } })),
                ],
              }
            : {}),
        },
        orderBy: [{ updatedAt: "desc" }],
      }),
      prisma.meetingNote.findMany({
        where: {
          projectId: id,
          driveFileId: { not: null },
          ...(rawFolderCode ? { driveFolderCode: { in: targetCodes } } : {}),
        },
        orderBy: [{ meetingDate: "desc" }],
      }),
    ]);

    const folderCodeByNodeId = new Map(folderNodes.map((f) => [f.id, f.code]));
    const fallbackDocs: Array<{
      id: string;
      name: string;
      folderCode: string;
      webViewLink: string;
      mimeType: string;
      modifiedTime: string | null;
      previewUrl: string;
    }> = [];
    const seenIds = new Set<string>();

    for (const node of dbDocNodes) {
      const fid = node.driveFileId!;
      if (seenIds.has(fid)) continue;
      seenIds.add(fid);
      const inferredCode =
        (node.parentNodeId ? folderCodeByNodeId.get(node.parentNodeId) : null) ??
        targetCodes.find((c) => node.code.startsWith(`${c}.`)) ??
        targetCodes[0];
      fallbackDocs.push({
        id: fid,
        name: node.name,
        folderCode: inferredCode,
        webViewLink: `https://docs.google.com/document/d/${fid}/edit`,
        mimeType: GOOGLE_DOC_MIME,
        modifiedTime: node.updatedAt.toISOString(),
        previewUrl: `/api/projects/${id}/docs?documentId=${encodeURIComponent(fid)}`,
      });
    }

    for (const mn of meetingNotes) {
      const fid = mn.driveFileId!;
      if (seenIds.has(fid)) continue;
      seenIds.add(fid);
      fallbackDocs.push({
        id: fid,
        name: mn.driveFileName || mn.title,
        folderCode: mn.driveFolderCode || "002.3",
        webViewLink:
          mn.driveWebViewLink ||
          `https://docs.google.com/document/d/${fid}/edit`,
        mimeType: GOOGLE_DOC_MIME,
        modifiedTime: mn.updatedAt.toISOString(),
        previewUrl: `/api/projects/${id}/docs?documentId=${encodeURIComponent(fid)}`,
      });
    }

    return NextResponse.json({
      ok: true,
      source: "db_fallback" as const,
      folderCode: targetCodes.join(","),
      docs: fallbackDocs,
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

    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        id: true,
        codeProjet: true,
        driveInternalRootId: true,
        driveExternalRootId: true,
      },
    });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const body = DocsPostSchema.parse(await req.json());

    if (body.action === "create") {
      const folderCode = normalizeDriveCode(body.folderCode || "002.3");
      if (folderCode.toUpperCase().startsWith("EXT.")) {
        throw new InternalOnlySyncForbiddenError(folderCode);
      }

      if (
        body.folderId &&
        (PROD_IMMUTABLE_IDS.has(body.folderId) ||
          PROTECTED_CONTAINER_IDS.has(body.folderId))
      ) {
        throw new SandboxViolationError({
          operation: "docs.createDocument",
          targetId: body.folderId,
          projectId: id,
          reason:
            "Identifiant PROD immuable ou conteneur protégé interdit en écriture.",
        });
      }

      assertNoCpConflict(project.codeProjet, null, body.title);

      const targetNode = body.folderId
        ? await prisma.driveNode.findFirst({
            where: {
              projectId: id,
              driveFileId: body.folderId,
              isFolder: true,
            },
          })
        : await prisma.driveNode.findFirst({
            where: {
              projectId: id,
              code: folderCode,
              isFolder: true,
            },
          });

      if (body.folderId && !targetNode) {
        throw new AppHttpError(
          403,
          "DOC_FORBIDDEN",
          "Le dossier Drive cible n'appartient pas à ce projet."
        );
      }

      if (!targetNode?.driveFileId) {
        throw new AppHttpError(
          400,
          "DRIVE_FOLDER_NOT_PROVISIONED",
          `Dossier Drive ${folderCode} non initialisé pour ce projet.`
        );
      }

      if (targetNode.code.toUpperCase().startsWith("EXT.")) {
        throw new InternalOnlySyncForbiddenError(targetNode.code);
      }

      if (
        PROD_IMMUTABLE_IDS.has(targetNode.driveFileId) ||
        PROTECTED_CONTAINER_IDS.has(targetNode.driveFileId)
      ) {
        throw new SandboxViolationError({
          operation: "docs.createDocument",
          targetId: targetNode.driveFileId,
          projectId: id,
          reason:
            "Le dossier Drive cible pointe vers un identifiant PROD immuable.",
        });
      }

      const gateway = await getGoogleGateway(
        id,
        prisma,
        currentUser?.id ?? null
      );
      if (!gateway.docs) {
        throw new AppHttpError(
          500,
          "DOCS_ADAPTER_UNAVAILABLE",
          "Adaptateur Google Docs indisponible."
        );
      }

      const paragraphs =
        body.paragraphs ??
        (body.initialContent
          ? body.initialContent
              .split(/\r?\n\r?\n/)
              .map((p) => p.trim())
              .filter(Boolean)
          : []);

      const created = await gateway.docs.createDocument({
        title: body.title,
        parentId: targetNode.driveFileId,
        paragraphs,
      });

      const policy = getSyncPolicy(targetNode.code);
      const isLocked0021 = isRetroplanningNodeCode(targetNode.code);
      const isExtEligible = isLocked0021 ? false : policy.isExtEligible;
      const allowPermanentExtSync = isLocked0021
        ? false
        : policy.allowPermanentExtSync;

      const docNode = await prisma.driveNode.create({
        data: {
          projectId: id,
          code: `${targetNode.code}.doc.${Date.now()}`,
          name: created.title,
          driveFileId: created.documentId,
          parentNodeId: targetNode.id,
          isFolder: false,
          mimeType: GOOGLE_DOC_MIME,
          isExtEligible,
          internalModifiedAt: new Date(),
        },
      });

      await prisma.syncStatus.create({
        data: {
          projectId: id,
          driveNodeId: docNode.id,
          validationStatus: "BROUILLON_INTERNE",
          driftDetected: false,
          allowPermanentExtSync,
        },
      });

      await prisma.auditLog.create({
        data: {
          projectId: id,
          actor: currentUser?.email ?? "user",
          action: "DOCS_DOCUMENT_CREATED",
          targetType: "GOOGLE_DOC",
          targetId: created.documentId,
          detailsJson: JSON.stringify({
            title: created.title,
            folderCode: targetNode.code,
            parentDriveId: targetNode.driveFileId,
          }),
        },
      });

      return NextResponse.json(
        {
          ok: true,
          document: created,
          folderCode: targetNode.code,
          driveNodeId: docNode.id,
        },
        { status: 201 }
      );
    }

    // action === "append"
    if (
      PROD_IMMUTABLE_IDS.has(body.documentId) ||
      PROTECTED_CONTAINER_IDS.has(body.documentId)
    ) {
      throw new SandboxViolationError({
        operation: "docs.appendParagraphs",
        targetId: body.documentId,
        projectId: id,
        reason:
          "Identifiant PROD immuable ou conteneur protégé interdit en écriture.",
      });
    }

    const matchingDocNodes = await prisma.driveNode.findMany({
      where: {
        projectId: id,
        driveFileId: body.documentId,
      },
      select: {
        code: true,
        parent: { select: { code: true } },
      },
    });
    const extDocNode = matchingDocNodes.find(
      (n) =>
        n.code.toUpperCase().startsWith("EXT.") ||
        Boolean(n.parent?.code.toUpperCase().startsWith("EXT."))
    );
    if (extDocNode) {
      throw new InternalOnlySyncForbiddenError(
        extDocNode.code.toUpperCase().startsWith("EXT.")
          ? extDocNode.code
          : extDocNode.parent!.code
      );
    }

    const gateway = await getGoogleGateway(id, prisma, currentUser?.id ?? null);
    if (!gateway.docs) {
      throw new AppHttpError(
        500,
        "DOCS_ADAPTER_UNAVAILABLE",
        "Adaptateur Google Docs indisponible."
      );
    }

    const owned = await verifyDocumentInProject({
      projectId: id,
      documentId: body.documentId,
      driveInternalRootId: project.driveInternalRootId,
      driveExternalRootId: project.driveExternalRootId,
      getFileMetadata: (fid) => gateway.drive.getFileMetadata(fid),
    });
    if (!owned) {
      throw new AppHttpError(
        403,
        "DOC_FORBIDDEN",
        "Ce document n'appartient pas à ce projet."
      );
    }

    const result = await gateway.docs.appendParagraphs({
      documentId: body.documentId,
      paragraphs: body.paragraphs,
    });

    await prisma.auditLog.create({
      data: {
        projectId: id,
        actor: currentUser?.email ?? "user",
        action: "DOCS_DOCUMENT_APPENDED",
        targetType: "GOOGLE_DOC",
        targetId: body.documentId,
        detailsJson: JSON.stringify({
          appendedCount: result.appendedCount,
        }),
      },
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return toErrorResponse(err);
  }
}
