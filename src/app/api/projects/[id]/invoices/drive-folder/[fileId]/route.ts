import { NextRequest, NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api-error";
import { assertProjectAccess, getCurrentUser } from "@/lib/auth/session";
import { getServices } from "@/lib/container";
import { AppHttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

function inferInlineMime(name: string, declaredMime?: string | null): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (declaredMime && declaredMime !== "application/octet-stream") {
    return declaredMime;
  }
  return "application/pdf";
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string; fileId: string }> }
) {
  try {
    const { id, fileId } = await context.params;
    const cleanFileId = fileId.trim();
    if (!cleanFileId) {
      throw new AppHttpError(400, "MISSING_FILE_ID", "Identifiant de fichier manquant.");
    }

    const currentUser = await getCurrentUser(prisma);
    await assertProjectAccess(prisma, id, currentUser, "VIEW");

    const project = await prisma.project.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!project) {
      throw new AppHttpError(404, "PROJECT_NOT_FOUND", "Projet introuvable.");
    }

    // Verify file belongs to this project's 01.3 Factures folder or one of its invoices
    const [folder0013, matchedInvoice] = await Promise.all([
      prisma.driveNode.findFirst({
        where: { projectId: id, code: "001.3" },
        select: { driveFileId: true },
      }),
      prisma.invoice.findFirst({
        where: {
          projectId: id,
          OR: [
            { driveFileId: cleanFileId },
            { vigilanceDriveFileId: cleanFileId },
            { id: cleanFileId },
          ],
        },
        select: {
          id: true,
          driveFileId: true,
          vigilanceDriveFileId: true,
          renamedFilename: true,
          originalFilename: true,
          vigilanceFilename: true,
          pdfData: true,
        },
      }),
    ]);

    let buffer: Buffer | null = null;
    let filename = "facture.pdf";
    let mimeType = "application/pdf";

    // Fast path: if matched to a local DB invoice with stored PDF bytes and it's not a vigilance doc
    if (
      matchedInvoice &&
      matchedInvoice.pdfData &&
      matchedInvoice.vigilanceDriveFileId !== cleanFileId
    ) {
      buffer = Buffer.from(matchedInvoice.pdfData);
      filename =
        matchedInvoice.renamedFilename ||
        matchedInvoice.originalFilename ||
        filename;
    }

    if (!buffer) {
      const { getGoogleGateway } = getServices();
      const gateway = await getGoogleGateway(id);

      let authorized = Boolean(matchedInvoice);
      let driveTargetId = cleanFileId;

      if (matchedInvoice && matchedInvoice.id === cleanFileId && matchedInvoice.driveFileId) {
        driveTargetId = matchedInvoice.driveFileId;
      }

      if (!authorized && folder0013?.driveFileId) {
        const meta = await gateway.drive.getFileMetadata(driveTargetId);
        if (meta.parents?.includes(folder0013.driveFileId)) {
          authorized = true;
          filename = meta.name || filename;
          mimeType = inferInlineMime(filename, meta.mimeType);
        }
      }

      if (!authorized) {
        throw new AppHttpError(
          403,
          "DRIVE_FILE_FORBIDDEN",
          "Ce fichier n'appartient pas au dossier Factures de ce projet."
        );
      }

      if (filename === "facture.pdf") {
        try {
          const meta = await gateway.drive.getFileMetadata(driveTargetId);
          filename = meta.name || filename;
          mimeType = inferInlineMime(filename, meta.mimeType);
        } catch {
          // keep default filename & mimeType
        }
      }

      buffer = await gateway.drive.downloadFile(driveTargetId);
    }

    if (!buffer || buffer.length === 0) {
      throw new AppHttpError(
        404,
        "DRIVE_FILE_EMPTY",
        "Impossible de charger l'aperçu de ce fichier."
      );
    }

    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    mimeType = inferInlineMime(filename, mimeType);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `inline; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
