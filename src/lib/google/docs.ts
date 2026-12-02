import { google, type docs_v1 } from "googleapis";
import { AppHttpError } from "@/lib/errors";
import {
  assertSandboxWriteAllowed,
  type ParentResolver,
  type SandboxProjectContext,
} from "@/lib/google/sandbox-guard";
import type {
  DocsAppendResult,
  DocsCreateResult,
  DocsDocumentSummary,
  DocsPort,
  DrivePort,
} from "@/lib/ports";

const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";

function extractParagraphsFromElements(
  elements: docs_v1.Schema$StructuralElement[] | undefined,
  out: string[]
): void {
  if (!elements || elements.length === 0) return;

  for (const el of elements) {
    if (el.paragraph?.elements) {
      const text = el.paragraph.elements
        .map((pe) => pe.textRun?.content ?? "")
        .join("")
        .replace(/\uE907/g, "")
        .trim();
      if (text.length > 0) {
        out.push(text);
      }
    }

    if (el.table?.tableRows) {
      for (const row of el.table.tableRows) {
        for (const cell of row.tableCells ?? []) {
          extractParagraphsFromElements(cell.content, out);
        }
      }
    }

    if (el.tableOfContents?.content) {
      extractParagraphsFromElements(el.tableOfContents.content, out);
    }
  }
}

export class DocsAdapter implements DocsPort {
  private readonly api: docs_v1.Docs;
  private readonly drive: DrivePort;
  private readonly resolver: ParentResolver;
  private readonly sandboxCtx: SandboxProjectContext;

  constructor(params: {
    auth: InstanceType<typeof google.auth.OAuth2>;
    drive: DrivePort;
    resolver: ParentResolver;
    sandboxCtx: SandboxProjectContext;
    rootUrl?: string;
  }) {
    this.api = google.docs({
      version: "v1",
      auth: params.auth,
      ...(params.rootUrl ? { rootUrl: params.rootUrl } : {}),
    });
    this.drive = params.drive;
    this.resolver = params.resolver;
    this.sandboxCtx = params.sandboxCtx;
  }

  async createDocument(params: {
    title: string;
    parentId: string;
    paragraphs?: string[];
  }): Promise<DocsCreateResult> {
    const cleanTitle = params.title.trim();
    if (!cleanTitle) {
      throw new AppHttpError(
        400,
        "DOC_TITLE_REQUIRED",
        "Le titre du document Google Docs est obligatoire."
      );
    }

    const cleanParentId = params.parentId.trim();
    await assertSandboxWriteAllowed({
      operation: "docs.createDocument",
      parentIds: [cleanParentId],
      resolver: this.resolver,
      ctx: this.sandboxCtx,
    });

    const textBody = (params.paragraphs ?? [])
      .map((p) => p.trim())
      .filter(Boolean)
      .join("\n\n");

    const created = await this.drive.createFile({
      name: cleanTitle,
      parentId: cleanParentId,
      mimeType: GOOGLE_DOC_MIME,
      sourceMimeType: "text/plain",
      body: textBody,
    });

    return {
      documentId: created.id,
      title: created.name || cleanTitle,
      webViewLink:
        created.webViewLink ||
        `https://docs.google.com/document/d/${created.id}/edit`,
    };
  }

  async getDocumentSummary(documentId: string): Promise<DocsDocumentSummary> {
    const cleanDocId = documentId.trim();
    if (!cleanDocId) {
      throw new AppHttpError(
        400,
        "DOC_ID_REQUIRED",
        "Identifiant de document Google Docs manquant."
      );
    }

    const res = await this.api.documents.get({
      documentId: cleanDocId,
    });

    const doc = res.data;
    const paragraphs: string[] = [];
    const bodyContent =
      doc.body?.content ?? doc.tabs?.[0]?.documentTab?.body?.content;
    extractParagraphsFromElements(bodyContent, paragraphs);

    const resolvedDocId = doc.documentId ?? cleanDocId;
    const previewText = paragraphs.join("\n\n").slice(0, 2000);
    const wordCount = paragraphs
      .join(" ")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    return {
      documentId: resolvedDocId,
      title: doc.title ?? "",
      revisionId: doc.revisionId ?? null,
      paragraphs: paragraphs.slice(0, 100),
      previewText,
      wordCount,
      webViewLink: `https://docs.google.com/document/d/${resolvedDocId}/edit`,
    };
  }

  async appendParagraphs(params: {
    documentId: string;
    paragraphs: string[];
  }): Promise<DocsAppendResult> {
    const cleanDocId = params.documentId.trim();

    // Always enforce SandboxGuard BEFORE empty-paragraphs check so PROD/unauthorized IDs always throw 403
    await assertSandboxWriteAllowed({
      operation: "docs.appendParagraphs",
      targetIds: [cleanDocId],
      resolver: this.resolver,
      ctx: this.sandboxCtx,
    });

    const clean = params.paragraphs.map((p) => p.trim()).filter(Boolean);
    if (clean.length === 0) {
      return { documentId: cleanDocId, appendedCount: 0 };
    }

    await this.api.documents.batchUpdate({
      documentId: cleanDocId,
      requestBody: {
        requests: [
          {
            insertText: {
              endOfSegmentLocation: { segmentId: "" },
              text: `\n${clean.join("\n\n")}\n`,
            },
          },
        ],
      },
    });

    return {
      documentId: cleanDocId,
      appendedCount: clean.length,
    };
  }
}
