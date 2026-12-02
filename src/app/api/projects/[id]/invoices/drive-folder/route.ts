import { NextRequest, NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api-error";
import {
  assertProjectAccess,
  buildVisibleInvoicesWhere,
  getCurrentUser,
} from "@/lib/auth/session";
import { getServices } from "@/lib/container";
import { AppHttpError } from "@/lib/errors";
import { extractInvoiceSequenceFromFilename } from "@/lib/invoices/numbering";
import { prisma } from "@/lib/prisma";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const ATTESTATION_RE = /(?:attestation|vigilance|urssaf)/i;

export interface DriveInvoiceFolderItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string | null;
  webViewLink: string;
  previewUrl: string;
  isAttestation: boolean;
  sequenceNumber: number | null;
}

export async function GET(
  _req: NextRequest,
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
        codeProjet: true,
        client: true,
        nomJeu: true,
        driveInternalRootId: true,
      },
    });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    const folder0013 = await prisma.driveNode.findFirst({
      where: { projectId: id, code: "001.3" },
      select: { driveFileId: true, name: true },
    });

    if (folder0013?.driveFileId) {
      try {
        const { getGoogleGateway } = getServices();
        const gateway = await getGoogleGateway(id);
        const children = await gateway.drive.listChildren(
          folder0013.driveFileId
        );

        const files: DriveInvoiceFolderItem[] = children
          .filter((f) => !f.trashed && f.mimeType !== FOLDER_MIME && Boolean(f.name))
          .map((f) => {
            const name = f.name.trim();
            const isAttestation = ATTESTATION_RE.test(name);
            return {
              id: f.id,
              name,
              mimeType: f.mimeType || "application/pdf",
              modifiedTime: f.modifiedTime ?? null,
              webViewLink:
                f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
              previewUrl: `/api/projects/${id}/invoices/drive-folder/${encodeURIComponent(f.id)}#toolbar=1&navpanes=0`,
              isAttestation,
              sequenceNumber: isAttestation
                ? null
                : extractInvoiceSequenceFromFilename(name),
            };
          })
          .sort((a, b) => {
            const tA = a.modifiedTime ? Date.parse(a.modifiedTime) : 0;
            const tB = b.modifiedTime ? Date.parse(b.modifiedTime) : 0;
            if (tA !== tB) return tB - tA;
            const seqA = a.sequenceNumber ?? -1;
            const seqB = b.sequenceNumber ?? -1;
            if (seqA !== seqB) return seqB - seqA;
            return b.name.localeCompare(a.name, "fr");
          });

        return NextResponse.json({
          source: "drive" as const,
          folderId: folder0013.driveFileId,
          folderName: folder0013.name || "01.3 Factures",
          folderUrl: `https://drive.google.com/drive/folders/${folder0013.driveFileId}`,
          files,
        });
      } catch {
        // Fallback cleanly to validated DB invoices if Drive API is temporarily unreachable
      }
    }

    // Fallback for no-Drive projects or disconnected Google session
    const dbInvoices = await prisma.invoice.findMany({
      where: {
        ...buildVisibleInvoicesWhere(id, currentUser),
        status: "VALIDATED",
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: {
        id: true,
        renamedFilename: true,
        originalFilename: true,
        driveFileId: true,
        updatedAt: true,
      },
    });

    const fallbackFiles: DriveInvoiceFolderItem[] = dbInvoices.map((inv) => {
      const name = inv.renamedFilename || inv.originalFilename;
      const previewUrl = inv.driveFileId
        ? `/api/projects/${id}/invoices/drive-folder/${encodeURIComponent(inv.driveFileId)}#toolbar=1&navpanes=0`
        : `/api/projects/${id}/invoices/${inv.id}/preview#toolbar=1&navpanes=0`;
      const webViewLink = inv.driveFileId
        ? `https://drive.google.com/file/d/${inv.driveFileId}/view`
        : `/api/projects/${id}/invoices/${inv.id}/preview`;
      return {
        id: inv.driveFileId || inv.id,
        name,
        mimeType: "application/pdf",
        modifiedTime: inv.updatedAt.toISOString(),
        webViewLink,
        previewUrl,
        isAttestation: false,
        sequenceNumber: extractInvoiceSequenceFromFilename(name),
      };
    });

    return NextResponse.json({
      source: "db_fallback" as const,
      folderId: folder0013?.driveFileId ?? null,
      folderName: folder0013?.name || "Factures validées (mode sans Drive)",
      folderUrl: folder0013?.driveFileId
        ? `https://drive.google.com/drive/folders/${folder0013.driveFileId}`
        : project.driveInternalRootId
          ? `https://drive.google.com/drive/folders/${project.driveInternalRootId}`
          : null,
      files: fallbackFiles,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
