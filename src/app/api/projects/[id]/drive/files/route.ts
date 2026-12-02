import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, getCurrentUser } from "@/lib/auth/session";
import { getGoogleGateway } from "@/lib/container";
import {
  InternalOnlySyncForbiddenError,
  assertExtSyncAllowed,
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

const FOLDER_MIME = "application/vnd.google-apps.folder";
const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";

const JsonUploadSchema = z.object({
  nodeCode: z.string().trim().optional(),
  folderCode: z.string().trim().optional(),
  folderId: z.string().trim().optional(),
  filename: z.string().trim().optional(),
  name: z.string().trim().optional(),
  mimeType: z.string().trim().optional(),
  contentBase64: z.string().optional(),
  contentText: z.string().optional(),
  allowPermanentExtSync: z.boolean().optional(),
});

function normalizeDriveCode(raw: string): string {
  return raw.trim().replace(/^0([1-9])(\.|$)/, "00$1$2");
}

function inferInlineMime(name: string, declaredMime?: string | null): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".txt") || lower.endsWith(".md")) return "text/plain; charset=utf-8";
  if (lower.endsWith(".csv")) return "text/csv; charset=utf-8";
  if (lower.endsWith(".json")) return "application/json";
  if (declaredMime && declaredMime !== "application/octet-stream") {
    return declaredMime;
  }
  return "application/octet-stream";
}

function isInternal001To006Code(code: string): boolean {
  return /^00[1-6](\.|$)/.test(code);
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
        budgetSheetId: true,
        retroplanningSheetId: true,
        reportingSheetId: true,
        weeklyTemplateSlidesId: true,
        reportingTemplateSlidesId: true,
      },
    });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const fileId = req.nextUrl.searchParams.get("fileId")?.trim() || null;
    const format = req.nextUrl.searchParams.get("format")?.trim() || null;

    if (fileId) {
      const gateway = await getGoogleGateway(
        id,
        prisma,
        currentUser?.id ?? null
      );

      const [
        matchedNode,
        matchedInvoice,
        matchedQuote,
        matchedMeeting,
        matchedRawFile,
        projectFolders,
      ] = await Promise.all([
        prisma.driveNode.findFirst({
          where: { projectId: id, driveFileId: fileId },
          select: { id: true },
        }),
        prisma.invoice.findFirst({
          where: {
            projectId: id,
            OR: [{ driveFileId: fileId }, { vigilanceDriveFileId: fileId }],
          },
          select: { id: true },
        }),
        prisma.quote.findFirst({
          where: { projectId: id, driveFileId: fileId },
          select: { id: true },
        }),
        prisma.meetingNote.findFirst({
          where: { projectId: id, driveFileId: fileId },
          select: { id: true },
        }),
        prisma.reportingRawFile.findFirst({
          where: { projectId: id, driveFileId: fileId },
          select: { id: true },
        }),
        prisma.driveNode.findMany({
          where: {
            projectId: id,
            isFolder: true,
            driveFileId: { not: null },
          },
          select: { driveFileId: true },
        }),
      ]);

      const directProjectMatch =
        fileId === project.budgetSheetId ||
        fileId === project.retroplanningSheetId ||
        fileId === project.reportingSheetId ||
        fileId === project.weeklyTemplateSlidesId ||
        fileId === project.reportingTemplateSlidesId;

      let authorized = Boolean(
        matchedNode ||
          matchedInvoice ||
          matchedQuote ||
          matchedMeeting ||
          matchedRawFile ||
          directProjectMatch
      );

      let meta: Awaited<ReturnType<typeof gateway.drive.getFileMetadata>> | null =
        null;
      try {
        meta = await gateway.drive.getFileMetadata(fileId);
      } catch (err) {
        if (!authorized) {
          throw new AppHttpError(
            403,
            "DRIVE_FILE_FORBIDDEN",
            "Ce fichier n'appartient pas à ce projet."
          );
        }
        throw err;
      }

      if (!authorized) {
        const allowedParentIds = new Set<string>(
          projectFolders
            .map((f) => f.driveFileId)
            .filter((fid): fid is string => Boolean(fid))
        );
        if (project.driveInternalRootId) {
          allowedParentIds.add(project.driveInternalRootId);
        }
        if (project.driveExternalRootId) {
          allowedParentIds.add(project.driveExternalRootId);
        }
        if ((meta.parents ?? []).some((p) => allowedParentIds.has(p))) {
          authorized = true;
        }
      }

      if (!authorized) {
        throw new AppHttpError(
          403,
          "DRIVE_FILE_FORBIDDEN",
          "Ce fichier n'appartient pas à ce projet."
        );
      }

      if (meta.mimeType === GOOGLE_DOC_MIME && format === "summary") {
        if (!gateway.docs) {
          throw new AppHttpError(
            500,
            "DOCS_ADAPTER_UNAVAILABLE",
            "Adaptateur Google Docs indisponible."
          );
        }
        const summary = await gateway.docs.getDocumentSummary(fileId);
        return NextResponse.json({ ok: true, summary });
      }

      const isWorkspaceDoc =
        meta.mimeType.startsWith("application/vnd.google-apps.") &&
        meta.mimeType !== FOLDER_MIME;

      const buffer = isWorkspaceDoc
        ? await gateway.drive.exportFile(fileId, "application/pdf")
        : await gateway.drive.downloadFile(fileId);

      const baseName = (meta.name || "fichier").replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );
      const safeName = isWorkspaceDoc && !baseName.toLowerCase().endsWith(".pdf")
        ? `${baseName}.pdf`
        : baseName;
      const contentType = isWorkspaceDoc
        ? "application/pdf"
        : inferInlineMime(meta.name || "", meta.mimeType);

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": `inline; filename="${safeName}"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, max-age=300",
        },
      });
    }

    const rawNodeCode =
      req.nextUrl.searchParams.get("nodeCode")?.trim() ||
      req.nextUrl.searchParams.get("folderCode")?.trim() ||
      null;
    const folderIdParam =
      req.nextUrl.searchParams.get("folderId")?.trim() || null;

    const allFolders = await prisma.driveNode.findMany({
      where: {
        projectId: id,
        isFolder: true,
      },
      orderBy: [{ code: "asc" }],
    });

    let targetFolders = allFolders;
    if (folderIdParam) {
      targetFolders = allFolders.filter((f) => f.driveFileId === folderIdParam);
      if (targetFolders.length === 0) {
        throw new AppHttpError(
          403,
          "DRIVE_FILE_FORBIDDEN",
          "Le dossier Drive demandé n'appartient pas à ce projet."
        );
      }
    } else if (rawNodeCode) {
      const normalized = normalizeDriveCode(rawNodeCode);
      targetFolders = allFolders.filter(
        (f) => f.code === normalized || f.code.startsWith(`${normalized}.`)
      );
    } else {
      targetFolders = allFolders.filter((f) => isInternal001To006Code(f.code));
    }

    try {
      const foldersWithDriveId = targetFolders.filter((f) =>
        Boolean(f.driveFileId)
      );
      if (foldersWithDriveId.length > 0) {
        const gateway = await getGoogleGateway(
          id,
          prisma,
          currentUser?.id ?? null
        );
        const files: Array<{
          id: string;
          name: string;
          mimeType: string;
          nodeCode: string;
          folderId: string;
          webViewLink: string;
          previewUrl: string;
          modifiedTime: string | null;
          isRetroplanningLocked: boolean;
          isProdImmutable: boolean;
          syncPolicy: ReturnType<typeof getSyncPolicy>;
        }> = [];
        const seen = new Set<string>();

        const batchSize = 10;
        for (let i = 0; i < foldersWithDriveId.length; i += batchSize) {
          const chunk = foldersWithDriveId.slice(i, i + batchSize);
          const results = await Promise.all(
            chunk.map(async (folder) => ({
              folder,
              children: await gateway.drive.listChildren(folder.driveFileId!),
            }))
          );

          for (const { folder, children } of results) {
            const policy = getSyncPolicy(folder.code);
            const retroLocked = isRetroplanningNodeCode(folder.code);
            for (const child of children) {
              if (
                child.trashed ||
                child.mimeType === FOLDER_MIME ||
                !child.id ||
                seen.has(child.id)
              ) {
                continue;
              }
              seen.add(child.id);
              files.push({
                id: child.id,
                name: child.name,
                mimeType: child.mimeType || "application/octet-stream",
                nodeCode: folder.code,
                folderId: folder.driveFileId!,
                webViewLink:
                  child.webViewLink ||
                  `https://drive.google.com/file/d/${child.id}/view`,
                previewUrl: `/api/projects/${id}/drive/files?fileId=${encodeURIComponent(child.id)}`,
                modifiedTime: child.modifiedTime ?? null,
                isRetroplanningLocked: retroLocked,
                isProdImmutable:
                  PROD_IMMUTABLE_IDS.has(child.id) ||
                  PROD_IMMUTABLE_IDS.has(folder.driveFileId!),
                syncPolicy: policy,
              });
            }
          }
        }

        return NextResponse.json({
          ok: true,
          source: "drive" as const,
          files,
        });
      }
    } catch {
      // Fall back cleanly to DB records when Google OAuth is disconnected
    }

    const folderById = new Map(targetFolders.map((f) => [f.id, f]));
    const targetFolderIds = targetFolders.map((f) => f.id);
    const targetCodes = targetFolders.map((f) => f.code);

    const dbFiles = await prisma.driveNode.findMany({
      where: {
        projectId: id,
        isFolder: false,
        driveFileId: { not: null },
        ...(folderIdParam || rawNodeCode
          ? {
              OR: [
                ...(targetFolderIds.length > 0
                  ? [{ parentNodeId: { in: targetFolderIds } }]
                  : []),
                ...targetCodes.map((c) => ({ code: { startsWith: `${c}.` } })),
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: "desc" }],
    });

    const scopedDbFiles =
      folderIdParam || rawNodeCode
        ? dbFiles
        : dbFiles.filter((node) => isInternal001To006Code(node.code));

    const fallbackFiles = scopedDbFiles.map((node) => {
      const parentFolder = node.parentNodeId
        ? folderById.get(node.parentNodeId)
        : undefined;
      const resolvedCode =
        parentFolder?.code ??
        targetCodes.find((c) => node.code.startsWith(`${c}.`)) ??
        node.code;
      const fid = node.driveFileId!;
      const folderDriveId = parentFolder?.driveFileId ?? "";
      return {
        id: fid,
        name: node.name,
        mimeType: node.mimeType || "application/octet-stream",
        nodeCode: resolvedCode,
        folderId: folderDriveId,
        webViewLink: `https://drive.google.com/file/d/${fid}/view`,
        previewUrl: `/api/projects/${id}/drive/files?fileId=${encodeURIComponent(fid)}`,
        modifiedTime: node.updatedAt.toISOString(),
        isRetroplanningLocked: isRetroplanningNodeCode(resolvedCode),
        isProdImmutable:
          PROD_IMMUTABLE_IDS.has(fid) ||
          (folderDriveId ? PROD_IMMUTABLE_IDS.has(folderDriveId) : false),
        syncPolicy: getSyncPolicy(resolvedCode),
      };
    });

    return NextResponse.json({
      ok: true,
      source: "db_fallback" as const,
      files: fallbackFiles,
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
      },
    });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const contentType = req.headers.get("content-type") ?? "";
    let rawNodeCode: string | undefined;
    let folderId: string | undefined;
    let filename = "";
    let mimeType = "application/octet-stream";
    let buffer: Buffer;
    let allowPermanentExtSync = false;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const fileEntry = formData.get("file");
      if (!(fileEntry instanceof File)) {
        throw new AppHttpError(
          400,
          "MISSING_FILE",
          "Aucun fichier fourni dans le formulaire."
        );
      }

      const rawNode = formData.get("nodeCode") ?? formData.get("folderCode");
      rawNodeCode =
        typeof rawNode === "string" && rawNode.trim()
          ? rawNode.trim()
          : undefined;

      const rawFolderId = formData.get("folderId");
      folderId =
        typeof rawFolderId === "string" && rawFolderId.trim()
          ? rawFolderId.trim()
          : undefined;

      const rawName = formData.get("name");
      filename =
        typeof rawName === "string" && rawName.trim()
          ? rawName.trim()
          : fileEntry.name.trim();
      mimeType = fileEntry.type || inferInlineMime(filename);
      buffer = Buffer.from(await fileEntry.arrayBuffer());

      const rawPerm = formData.get("allowPermanentExtSync");
      allowPermanentExtSync = rawPerm === "true" || rawPerm === "1";
    } else {
      const parsed = JsonUploadSchema.parse(await req.json());
      rawNodeCode = parsed.nodeCode || parsed.folderCode;
      folderId = parsed.folderId;
      filename = (parsed.filename || parsed.name || "").trim();
      mimeType = parsed.mimeType || inferInlineMime(filename);
      allowPermanentExtSync = Boolean(parsed.allowPermanentExtSync);
      buffer = parsed.contentBase64
        ? Buffer.from(parsed.contentBase64, "base64")
        : Buffer.from(parsed.contentText ?? "", "utf8");
    }

    if (!filename) {
      throw new AppHttpError(
        400,
        "MISSING_FILENAME",
        "Le nom du fichier est obligatoire."
      );
    }

    const normalizedCode = rawNodeCode ? normalizeDriveCode(rawNodeCode) : null;
    if (normalizedCode && normalizedCode.toUpperCase().startsWith("EXT.")) {
      throw new InternalOnlySyncForbiddenError(normalizedCode);
    }

    if (
      folderId &&
      (PROD_IMMUTABLE_IDS.has(folderId) ||
        PROTECTED_CONTAINER_IDS.has(folderId))
    ) {
      throw new SandboxViolationError({
        operation: "drive.files.upload",
        targetId: folderId,
        projectId: id,
        reason:
          "Identifiant PROD immuable ou conteneur protégé interdit en écriture.",
      });
    }

    const targetFolder = folderId
      ? await prisma.driveNode.findFirst({
          where: { projectId: id, driveFileId: folderId, isFolder: true },
        })
      : normalizedCode
        ? await prisma.driveNode.findFirst({
            where: { projectId: id, code: normalizedCode, isFolder: true },
          })
        : null;

    if (folderId && !targetFolder) {
      throw new AppHttpError(
        403,
        "DRIVE_FOLDER_FORBIDDEN",
        "Le dossier Drive cible n'appartient pas à ce projet."
      );
    }

    if (!targetFolder && !normalizedCode) {
      throw new AppHttpError(
        400,
        "TARGET_FOLDER_REQUIRED",
        "Précisez nodeCode (001..006) ou folderId pour déposer le fichier."
      );
    }

    const resolvedCode = targetFolder?.code ?? normalizedCode!;
    if (resolvedCode.toUpperCase().startsWith("EXT.")) {
      throw new InternalOnlySyncForbiddenError(resolvedCode);
    }

    if (!isInternal001To006Code(resolvedCode)) {
      throw new AppHttpError(
        400,
        "INVALID_DRIVE_NODE_CODE",
        `Le nœud Drive "${resolvedCode}" n'appartient pas à l'arborescence interne 001..006.`
      );
    }

    if (allowPermanentExtSync) {
      assertExtSyncAllowed(resolvedCode);
    }

    assertNoCpConflict(project.codeProjet, null, filename);

    const targetParentDriveId = folderId || targetFolder?.driveFileId;
    if (!targetParentDriveId) {
      throw new AppHttpError(
        400,
        "DRIVE_FOLDER_NOT_PROVISIONED",
        `Dossier Drive ${resolvedCode} non initialisé pour ce projet.`
      );
    }

    if (
      PROD_IMMUTABLE_IDS.has(targetParentDriveId) ||
      PROTECTED_CONTAINER_IDS.has(targetParentDriveId)
    ) {
      throw new SandboxViolationError({
        operation: "drive.files.upload",
        targetId: targetParentDriveId,
        projectId: id,
        reason:
          "Le dossier Drive cible pointe vers un identifiant PROD immuable.",
      });
    }

    const gateway = await getGoogleGateway(id, prisma, currentUser?.id ?? null);
    const uploaded = await gateway.drive.createFile({
      name: filename,
      parentId: targetParentDriveId,
      mimeType,
      body: buffer,
    });

    const policy = getSyncPolicy(resolvedCode);
    const isLocked0021 = isRetroplanningNodeCode(resolvedCode);
    const isExtEligible = isLocked0021 ? false : policy.isExtEligible;
    const persistAllowPermanentExtSync = isLocked0021
      ? false
      : policy.allowPermanentExtSync;

    const fileNode = await prisma.driveNode.create({
      data: {
        projectId: id,
        code: `${resolvedCode}.file.${Date.now()}`,
        name: uploaded.name || filename,
        driveFileId: uploaded.id,
        parentNodeId: targetFolder?.id ?? null,
        isFolder: false,
        mimeType: uploaded.mimeType || mimeType,
        isExtEligible,
        internalModifiedAt: new Date(),
      },
    });

    await prisma.syncStatus.create({
      data: {
        projectId: id,
        driveNodeId: fileNode.id,
        validationStatus: "BROUILLON_INTERNE",
        driftDetected: false,
        allowPermanentExtSync: persistAllowPermanentExtSync,
      },
    });

    await prisma.auditLog.create({
      data: {
        projectId: id,
        actor: currentUser?.email ?? "user",
        action: "DRIVE_FILE_UPLOADED",
        targetType: "DRIVE_FILE",
        targetId: uploaded.id,
        detailsJson: JSON.stringify({
          filename: uploaded.name || filename,
          nodeCode: resolvedCode,
          parentDriveId: targetParentDriveId,
          isExtEligible,
          allowPermanentExtSync: persistAllowPermanentExtSync,
        }),
      },
    });

    return NextResponse.json(
      {
        ok: true,
        file: {
          id: uploaded.id,
          name: uploaded.name || filename,
          mimeType: uploaded.mimeType || mimeType,
          nodeCode: resolvedCode,
          folderId: targetParentDriveId,
          webViewLink:
            uploaded.webViewLink ||
            `https://drive.google.com/file/d/${uploaded.id}/view`,
          previewUrl: `/api/projects/${id}/drive/files?fileId=${encodeURIComponent(uploaded.id)}`,
          isRetroplanningLocked: isLocked0021,
          isProdImmutable: false,
          isExtEligible,
          allowPermanentExtSync: persistAllowPermanentExtSync,
          syncPolicy: policy,
        },
        driveNodeId: fileNode.id,
      },
      { status: 201 }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
