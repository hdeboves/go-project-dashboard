import { google, type gmail_v1 } from "googleapis";
import type { GmailMessageDetail, GmailPort } from "@/lib/ports";

function decodeBase64Url(data: string | null | undefined): Buffer {
  if (!data) return Buffer.alloc(0);
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64");
}

function encodeBase64Url(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function encodeRfc2047Subject(subject: string): string {
  const b64 = Buffer.from(subject, "utf8").toString("base64");
  return `=?UTF-8?B?${b64}?=`;
}

export function wrapBase64Lines(base64: string, lineLength = 76): string {
  if (!base64) return "";
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += lineLength) {
    chunks.push(base64.slice(i, i + lineLength));
  }
  return chunks.join("\r\n");
}

function decodeHtmlAttributeEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

export function extractGoogleDriveFileIdFromUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    if (
      host === "drive.google.com" ||
      host === "docs.google.com" ||
      host.endsWith(".drive.google.com")
    ) {
      const idParam = u.searchParams.get("id");
      if (idParam && /^[a-zA-Z0-9_-]{10,128}$/.test(idParam)) {
        return idParam;
      }
      const fileMatch = /\/file\/d\/([a-zA-Z0-9_-]{10,128})/.exec(u.pathname);
      if (fileMatch) return fileMatch[1];
    }
    if (host.endsWith("googleusercontent.com")) {
      const lhMatch = /\/d\/([a-zA-Z0-9_-]{10,128})/.exec(u.pathname);
      if (lhMatch) return lhMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

export interface InlineMimeImage {
  cid: string;
  mimeType: string;
  filename: string;
  content: Buffer;
}

const MAX_INLINE_SIGNATURE_IMAGE_BYTES = 2 * 1024 * 1024;

function extensionForImageMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("png")) return "png";
  if (lower.includes("jpeg") || lower.includes("jpg")) return "jpg";
  if (lower.includes("gif")) return "gif";
  if (lower.includes("webp")) return "webp";
  if (lower.includes("svg")) return "svg";
  return "png";
}

function isGoogleHostedUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === "google.com" ||
      host.endsWith(".google.com") ||
      host.endsWith(".googleusercontent.com")
    );
  } catch {
    return false;
  }
}

async function fetchImageBytesWithTimeout(
  url: string,
  headers?: Record<string, string>,
  timeoutMs = 4500
): Promise<{ mimeType: string; content: Buffer } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const rawContentType = (res.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!rawContentType.startsWith("image/")) return null;
    const arrayBuf = await res.arrayBuffer();
    if (
      arrayBuf.byteLength === 0 ||
      arrayBuf.byteLength > MAX_INLINE_SIGNATURE_IMAGE_BYTES
    ) {
      return null;
    }
    return {
      mimeType: rawContentType,
      content: Buffer.from(arrayBuf),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function inlineHtmlSignatureImages(params: {
  html: string;
  getAccessToken?: () => Promise<string | null>;
}): Promise<{ html: string; inlineImages: InlineMimeImage[] }> {
  const imgSrcRegex = /(<img\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi;
  const matches = Array.from(params.html.matchAll(imgSrcRegex));
  if (matches.length === 0) {
    return { html: params.html, inlineImages: [] };
  }

  let cachedToken: string | null | undefined;
  const resolveToken = async (): Promise<string | null> => {
    if (cachedToken !== undefined) return cachedToken;
    try {
      cachedToken = (await params.getAccessToken?.()) ?? null;
    } catch {
      cachedToken = null;
    }
    return cachedToken;
  };

  const urlToImage = new Map<string, InlineMimeImage | null>();
  const inlineImages: InlineMimeImage[] = [];

  for (const match of matches) {
    const rawAttrVal = match[3] ?? "";
    const decodedSrc = decodeHtmlAttributeEntities(rawAttrVal).trim();
    if (!decodedSrc || decodedSrc.startsWith("cid:")) continue;
    if (urlToImage.has(decodedSrc)) continue;

    let resolved: { mimeType: string; content: Buffer } | null = null;

    const dataMatch = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(
      decodedSrc
    );
    if (dataMatch) {
      const mimeType = dataMatch[1].toLowerCase();
      const buf = Buffer.from(dataMatch[2].replace(/\s+/g, ""), "base64");
      if (buf.length > 0 && buf.length <= MAX_INLINE_SIGNATURE_IMAGE_BYTES) {
        resolved = { mimeType, content: buf };
      }
    } else if (/^https?:\/\//i.test(decodedSrc)) {
      const driveFileId = extractGoogleDriveFileIdFromUrl(decodedSrc);

      // 1. Try direct HTTPS fetch first (fast path for public CDN / googleusercontent URLs)
      resolved = await fetchImageBytesWithTimeout(decodedSrc);

      // 2. If Google-hosted and unauthenticated fetch failed (e.g. Drive / Gmail private URL), retry with OAuth2 token
      if (!resolved && driveFileId) {
        const token = await resolveToken();
        if (token) {
          resolved = await fetchImageBytesWithTimeout(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media&supportsAllDrives=true`,
            { Authorization: `Bearer ${token}` }
          );
        }
      }
      if (!resolved && isGoogleHostedUrl(decodedSrc)) {
        const token = await resolveToken();
        if (token) {
          resolved = await fetchImageBytesWithTimeout(decodedSrc, {
            Authorization: `Bearer ${token}`,
          });
        }
      }
    }

    if (resolved) {
      const idx = inlineImages.length;
      const ext = extensionForImageMime(resolved.mimeType);
      const img: InlineMimeImage = {
        cid: `sig_img_${idx}@golintrus.local`,
        mimeType: resolved.mimeType,
        filename: `signature_${idx}.${ext}`,
        content: resolved.content,
      };
      inlineImages.push(img);
      urlToImage.set(decodedSrc, img);
    } else {
      urlToImage.set(decodedSrc, null);
    }
  }

  if (inlineImages.length === 0) {
    return { html: params.html, inlineImages: [] };
  }

  const rewrittenHtml = params.html.replace(
    imgSrcRegex,
    (full, prefix: string, quote: string, rawVal: string) => {
      const decodedSrc = decodeHtmlAttributeEntities(rawVal).trim();
      const img = urlToImage.get(decodedSrc);
      if (!img) return full;
      return `${prefix}${quote}cid:${img.cid}${quote}`;
    }
  );

  return { html: rewrittenHtml, inlineImages };
}

function escapeHtmlForEmail(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function plainTextToEmailHtml(text: string): string {
  const htmlLines = escapeHtmlForEmail(text).replace(/\r?\n/g, "<br>");
  return `<div dir="ltr">${htmlLines}</div>`;
}

export function htmlSignatureToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function appendGmailSignatureToDraftBody(params: {
  textBody: string;
  htmlBody?: string;
  signatureHtml?: string | null;
}): { textBody: string; htmlBody?: string } {
  const sigHtml = (params.signatureHtml ?? "").trim();
  if (!sigHtml) {
    return { textBody: params.textBody, htmlBody: params.htmlBody };
  }

  // Avoid double-appending if caller already injected a Gmail signature block
  if (params.htmlBody && /class=["'][^"']*gmail_signature/i.test(params.htmlBody)) {
    return { textBody: params.textBody, htmlBody: params.htmlBody };
  }

  const sigPlain = htmlSignatureToPlainText(sigHtml);
  const nextTextBody = sigPlain
    ? `${params.textBody.trimEnd()}\n\n--\n${sigPlain}`
    : params.textBody;

  const signatureDiv = `<div class="gmail_signature" dir="ltr" data-smartmail="gmail_signature">${sigHtml}</div>`;
  let nextHtmlBody: string;
  if (params.htmlBody) {
    if (/<\/body>/i.test(params.htmlBody)) {
      nextHtmlBody = params.htmlBody.replace(
        /<\/body>/i,
        `<br><br>${signatureDiv}</body>`
      );
    } else {
      nextHtmlBody = `${params.htmlBody}<br><br>${signatureDiv}`;
    }
  } else {
    nextHtmlBody = `${plainTextToEmailHtml(params.textBody)}<br><br>${signatureDiv}`;
  }

  return {
    textBody: nextTextBody,
    htmlBody: nextHtmlBody,
  };
}

function extractParts(
  payload: gmail_v1.Schema$MessagePart | undefined,
  acc: {
    textBody: string[];
    htmlBody: string[];
    attachments: GmailMessageDetail["attachments"];
  }
): void {
  if (!payload) return;

  const filename = payload.filename ?? "";
  const attachmentId = payload.body?.attachmentId ?? "";
  if (filename && attachmentId) {
    acc.attachments.push({
      attachmentId,
      filename,
      mimeType: payload.mimeType ?? "application/octet-stream",
      size: payload.body?.size ?? 0,
    });
  } else if (payload.mimeType === "text/plain" && payload.body?.data) {
    acc.textBody.push(decodeBase64Url(payload.body.data).toString("utf8"));
  } else if (payload.mimeType === "text/html" && payload.body?.data) {
    acc.htmlBody.push(decodeBase64Url(payload.body.data).toString("utf8"));
  }

  for (const child of payload.parts ?? []) {
    extractParts(child, acc);
  }
}

export class GmailAdapter implements GmailPort {
  private readonly api: gmail_v1.Gmail;
  private readonly auth: InstanceType<typeof google.auth.OAuth2>;

  // Note: Draft-First invariant — GmailAdapter intentionally does NOT implement sendMessage or call users.messages.send.
  constructor(params: {
    auth: InstanceType<typeof google.auth.OAuth2>;
    rootUrl?: string;
  }) {
    this.auth = params.auth;
    this.api = google.gmail({
      version: "v1",
      auth: params.auth,
      ...(params.rootUrl ? { rootUrl: params.rootUrl } : {}),
    });
  }

  async listMessages(params: {
    q?: string;
    maxResults?: number;
    pageToken?: string;
    labelIds?: string[];
  }): Promise<{
    messages: Array<{ id: string; threadId?: string | null }>;
    nextPageToken?: string | null;
  }> {
    const res = await this.api.users.messages.list({
      userId: "me",
      q: params.q,
      maxResults: params.maxResults ?? 25,
      pageToken: params.pageToken,
      labelIds: params.labelIds,
    });
    return {
      messages: (res.data.messages ?? []).map((m) => ({
        id: m.id ?? "",
        threadId: m.threadId ?? null,
      })),
      nextPageToken: res.data.nextPageToken ?? null,
    };
  }

  async getMessage(messageId: string): Promise<GmailMessageDetail> {
    const res = await this.api.users.messages.get({
      userId: "me",
      id: messageId,
      format: "full",
    });
    const msg = res.data;
    const headers = msg.payload?.headers ?? [];
    const headerValue = (name: string) =>
      headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())
        ?.value ?? "";

    const acc = {
      textBody: [] as string[],
      htmlBody: [] as string[],
      attachments: [] as GmailMessageDetail["attachments"],
    };
    extractParts(msg.payload, acc);

    return {
      id: msg.id ?? messageId,
      threadId: msg.threadId ?? null,
      subject: headerValue("Subject"),
      from: headerValue("From"),
      to: headerValue("To"),
      date: headerValue("Date"),
      snippet: msg.snippet ?? "",
      textBody: acc.textBody.join("\n"),
      htmlBody: acc.htmlBody.join("\n"),
      labelIds: msg.labelIds ?? [],
      attachments: acc.attachments,
    };
  }

  async getAttachment(params: {
    messageId: string;
    attachmentId: string;
  }): Promise<Buffer> {
    const res = await this.api.users.messages.attachments.get({
      userId: "me",
      messageId: params.messageId,
      id: params.attachmentId,
    });
    return decodeBase64Url(res.data.data);
  }

  async listLabels(): Promise<
    Array<{ id: string; name: string; type?: string }>
  > {
    const res = await this.api.users.labels.list({ userId: "me" });
    return (res.data.labels ?? []).map((l) => ({
      id: l.id ?? "",
      name: l.name ?? "",
      type: l.type ?? undefined,
    }));
  }

  async ensureLabel(name: string): Promise<{ id: string; name: string }> {
    const existing = await this.listLabels();
    const found = existing.find(
      (l) => l.name.toLowerCase() === name.toLowerCase()
    );
    if (found) {
      return { id: found.id, name: found.name };
    }
    const res = await this.api.users.labels.create({
      userId: "me",
      requestBody: {
        name,
        labelListVisibility: "labelShow",
        messageListVisibility: "show",
      },
    });
    return {
      id: res.data.id ?? "",
      name: res.data.name ?? name,
    };
  }

  async modifyMessageLabels(params: {
    messageId: string;
    addLabelIds?: string[];
    removeLabelIds?: string[];
  }): Promise<void> {
    await this.api.users.messages.modify({
      userId: "me",
      id: params.messageId,
      requestBody: {
        addLabelIds: params.addLabelIds,
        removeLabelIds: params.removeLabelIds,
      },
    });
  }

  private async fetchDefaultSignatureHtml(): Promise<string | null> {
    try {
      const res = await this.api.users.settings.sendAs.list({ userId: "me" });
      const aliases = res.data.sendAs ?? [];
      const preferred =
        aliases.find((a) => a.isDefault && a.signature?.trim()) ??
        aliases.find((a) => a.isPrimary && a.signature?.trim()) ??
        aliases.find((a) => Boolean(a.signature?.trim()));
      return preferred?.signature?.trim() || null;
    } catch {
      // Graceful fallback: never block draft creation if sendAs settings are unavailable
      return null;
    }
  }

  async createDraft(params: {
    to: string;
    cc?: string[];
    subject: string;
    textBody: string;
    htmlBody?: string;
    attachments?: Array<{
      filename: string;
      mimeType: string;
      content: Buffer;
    }>;
  }): Promise<{ draftId: string; messageId: string | null }> {
    const signatureHtml = await this.fetchDefaultSignatureHtml();
    const composed = appendGmailSignatureToDraftBody({
      textBody: params.textBody,
      htmlBody: params.htmlBody,
      signatureHtml,
    });
    const effectiveTextBody = composed.textBody;
    let effectiveHtmlBody = composed.htmlBody;
    let inlineImages: InlineMimeImage[] = [];

    if (effectiveHtmlBody) {
      const inlined = await inlineHtmlSignatureImages({
        html: effectiveHtmlBody,
        getAccessToken: async () => {
          const tokenRes = await this.auth.getAccessToken();
          return typeof tokenRes === "string"
            ? tokenRes
            : (tokenRes?.token ?? null);
        },
      });
      effectiveHtmlBody = inlined.html;
      inlineImages = inlined.inlineImages;
    }

    const stripCrlf = (val: string) => val.replace(/[\r\n]+/g, " ").trim();
    const safeTo = stripCrlf(params.to);
    const safeCc = (params.cc ?? [])
      .map((entry) => stripCrlf(entry))
      .filter(Boolean);

    const headers: string[] = [
      `To: ${safeTo}`,
      ...(safeCc.length > 0 ? [`Cc: ${safeCc.join(", ")}`] : []),
      `Subject: ${encodeRfc2047Subject(stripCrlf(params.subject))}`,
      "MIME-Version: 1.0",
    ];

    const buildHtmlOrRelatedPart = (
      html: string,
      images: InlineMimeImage[],
      nonce: string
    ): string[] => {
      const htmlB64 = wrapBase64Lines(Buffer.from(html, "utf8").toString("base64"));
      if (images.length === 0) {
        return [
          'Content-Type: text/html; charset="UTF-8"',
          "Content-Transfer-Encoding: base64",
          "",
          htmlB64,
        ];
      }
      const relBoundary = `go_rel_${nonce}`;
      const relParts: string[] = [
        `Content-Type: multipart/related; boundary="${relBoundary}"`,
        "",
        `--${relBoundary}`,
        'Content-Type: text/html; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        htmlB64,
      ];
      for (const img of images) {
        relParts.push(
          `--${relBoundary}`,
          `Content-Type: ${img.mimeType}; name="${img.filename}"`,
          "Content-Transfer-Encoding: base64",
          `Content-ID: <${img.cid}>`,
          `Content-Disposition: inline; filename="${img.filename}"`,
          "",
          wrapBase64Lines(img.content.toString("base64"))
        );
      }
      relParts.push(`--${relBoundary}--`);
      return relParts;
    };

    const nonce = `${Date.now().toString(16)}_${Math.random().toString(16).slice(2, 8)}`;
    const textB64 = wrapBase64Lines(
      Buffer.from(effectiveTextBody, "utf8").toString("base64")
    );
    const hasAttachments =
      Boolean(params.attachments) && (params.attachments?.length ?? 0) > 0;
    let bodySection: string;

    if (!hasAttachments && !effectiveHtmlBody) {
      headers.push('Content-Type: text/plain; charset="UTF-8"');
      headers.push("Content-Transfer-Encoding: base64");
      bodySection = textB64;
    } else if (!hasAttachments && effectiveHtmlBody) {
      const altBoundary = `go_alt_${nonce}`;
      headers.push(
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`
      );
      bodySection = [
        `--${altBoundary}`,
        'Content-Type: text/plain; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        textB64,
        `--${altBoundary}`,
        ...buildHtmlOrRelatedPart(effectiveHtmlBody, inlineImages, nonce),
        `--${altBoundary}--`,
      ].join("\r\n");
    } else {
      const mixedBoundary = `go_mix_${nonce}`;
      headers.push(
        `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`
      );

      const parts: string[] = [];
      if (effectiveHtmlBody) {
        const altBoundary = `go_alt_${nonce}`;
        parts.push(
          `--${mixedBoundary}`,
          `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
          "",
          `--${altBoundary}`,
          'Content-Type: text/plain; charset="UTF-8"',
          "Content-Transfer-Encoding: base64",
          "",
          textB64,
          `--${altBoundary}`,
          ...buildHtmlOrRelatedPart(effectiveHtmlBody, inlineImages, nonce),
          `--${altBoundary}--`
        );
      } else {
        parts.push(
          `--${mixedBoundary}`,
          'Content-Type: text/plain; charset="UTF-8"',
          "Content-Transfer-Encoding: base64",
          "",
          textB64
        );
      }

      for (const att of params.attachments ?? []) {
        const safeFilename =
          att.filename.replace(/[\r\n"\\]+/g, "").trim() || "document.pdf";
        const safeMimeType =
          att.mimeType.replace(/[\r\n;]+/g, "").trim() || "application/pdf";
        parts.push(
          `--${mixedBoundary}`,
          `Content-Type: ${safeMimeType}; name="${safeFilename}"`,
          "Content-Transfer-Encoding: base64",
          `Content-Disposition: attachment; filename="${safeFilename}"`,
          "",
          wrapBase64Lines(att.content.toString("base64"))
        );
      }
      parts.push(`--${mixedBoundary}--`);
      bodySection = parts.join("\r\n");
    }

    const rawMime = `${headers.join("\r\n")}\r\n\r\n${bodySection}`;
    const raw = encodeBase64Url(Buffer.from(rawMime, "utf8"));

    const res = await this.api.users.drafts.create({
      userId: "me",
      requestBody: {
        message: { raw },
      },
    });

    return {
      draftId: res.data.id ?? "",
      messageId: res.data.message?.id ?? null,
    };
  }
}
