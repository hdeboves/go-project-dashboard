import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { USER_SESSION_COOKIE, encodeSessionToken } from "@/lib/auth/session";
import { clearCryptoKeyCacheForTests, encryptSecret } from "@/lib/crypto";
import { clearOAuthRefreshLockForTests } from "@/lib/google/oauth";
import {
  clearSandboxCacheForTests,
  type SandboxViolationError,
} from "@/lib/google/sandbox-guard";
import type {
  CalendarEventItem,
  CalendarPort,
  GeminiPort,
  GmailMessageDetail,
  GmailPort,
  GoogleWorkspacePort,
  InfluenceVisionOutput,
  InvoiceExtractionOutput,
  RetroVeilleOutput,
  SheetsPort,
  SlidesPort,
} from "@/lib/ports";
import {
  createInMemoryGeminiDouble,
  createInMemoryGoogleDouble,
  type InMemoryDriveDouble,
} from "../../doubles/in-memory-google";
import { createInMemoryPrisma, type InMemoryPrismaClient } from "./in-memory-prisma";

const globalForIntegration = globalThis as unknown as {
  __GO_INT_PRISMA__?: InMemoryPrismaClient;
  __GO_INT_COOKIES__?: Map<string, string>;
};

export function getSharedInMemoryPrisma(): InMemoryPrismaClient {
  if (!globalForIntegration.__GO_INT_PRISMA__) {
    globalForIntegration.__GO_INT_PRISMA__ = createInMemoryPrisma();
  }
  return globalForIntegration.__GO_INT_PRISMA__;
}

function getCookieMap(): Map<string, string> {
  if (!globalForIntegration.__GO_INT_COOKIES__) {
    globalForIntegration.__GO_INT_COOKIES__ = new Map<string, string>();
  }
  return globalForIntegration.__GO_INT_COOKIES__;
}

export function getTestCookieStore() {
  const map = getCookieMap();
  return {
    get(name: string) {
      const value = map.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
    getAll() {
      return Array.from(map.entries()).map(([name, value]) => ({
        name,
        value,
      }));
    },
    has(name: string) {
      return map.has(name);
    },
    set(name: string, value: string) {
      map.set(name, value);
    },
    delete(name: string) {
      map.delete(name);
    },
  };
}

export interface RecordedDraftCall {
  draftId: string;
  messageId: string;
  to: string;
  cc: string[];
  subject: string;
  textBody: string;
  htmlBody?: string;
  attachments: Array<{ filename: string; mimeType: string; size: number }>;
}

export interface TrackedGoogleDouble extends GoogleWorkspacePort {
  drive: InMemoryDriveDouble;
  gmailLog: {
    draftsCreated: RecordedDraftCall[];
    readonly messagesSentCount: number;
    sendAttempts: Array<{ method: string; payload?: unknown }>;
    labelsModified: Array<{ messageId: string; addLabelIds?: string[]; removeLabelIds?: string[] }>;
    seedMessage: (msg: GmailMessageDetail, attachmentContents?: Record<string, Buffer>) => void;
    clearMessages: () => void;
  };
  sheetsLog: {
    spreadsheets: Map<
      string,
      {
        title: string;
        sheets: Array<{ sheetId: number; title: string }>;
        values: unknown[][];
        notes: Array<{
          sheetId: number;
          rowIndex: number;
          columnIndex: number;
          note: string;
        }>;
      }
    >;
    updateValuesCalls: Array<{
      spreadsheetId: string;
      range: string;
      values: unknown[][];
    }>;
    appendValuesCalls: Array<{
      spreadsheetId: string;
      range: string;
      values: unknown[][];
    }>;
    batchUpdateCalls: Array<{
      spreadsheetId: string;
      requests: Record<string, unknown>[];
    }>;
    updateCellNoteCalls: Array<{
      spreadsheetId: string;
      sheetId: number;
      rowIndex: number;
      columnIndex: number;
      note: string;
    }>;
    addChartCalls: Array<{
      spreadsheetId: string;
      spec: Record<string, unknown>;
    }>;
    seedBudgetSheet: (spreadsheetId: string, rows: Array<{ objet: string; qty?: number; days?: number; unitCost?: number; totalHt?: number }>) => void;
  };
  slidesLog: {
    presentations: Map<string, Record<string, unknown>>;
    replaceAllTextCalls: Array<{
      presentationId: string;
      replacements: Array<{ token: string; value: string }>;
    }>;
    replaceShapesWithDriveImageCalls: Array<{
      presentationId: string;
      containsText: string;
      driveFileId: string;
    }>;
    embedSheetsChartCalls: Array<{
      presentationId: string;
      pageObjectId: string;
      spreadsheetId: string;
      chartId: number;
      linkingMode?: string;
    }>;
    updateTableCellsCalls: Array<{
      presentationId: string;
      tableObjectId: string;
    }>;
    batchUpdateCalls: Array<{
      presentationId: string;
      requests: Record<string, unknown>[];
    }>;
  };
  calendarLog: {
    createdCalendars: Array<{ calendarId: string; summary: string }>;
    eventsByCalendar: Map<string, CalendarEventItem[]>;
    insertCalls: Array<{ calendarId: string; summary: string; eventId: string }>;
    patchCalls: Array<{ calendarId: string; eventId: string }>;
    deleteCalls: Array<{ calendarId: string; eventId: string }>;
  };
}

export function createTrackedGoogleDouble(
  prisma: InMemoryPrismaClient,
  allowedRootIds: string[] = []
): TrackedGoogleDouble {
  const base = createInMemoryGoogleDouble(allowedRootIds);

  // Wire onViolation to AuditLog just like GoogleWorkspaceGateway.fromPrisma
  const driveWithCtx = base.drive as unknown as {
    sandboxCtx: {
      allowedRootIds: string[];
      onViolation?: (err: SandboxViolationError) => Promise<void>;
    };
  };
  driveWithCtx.sandboxCtx.onViolation = async (err: SandboxViolationError) => {
    await prisma.auditLog.create({
      data: {
        projectId: err.projectId ?? null,
        actor: "system:sandbox-guard",
        action: "SANDBOX_VIOLATION_BLOCKED",
        targetType: "GOOGLE_RESOURCE",
        targetId: err.targetId,
        detailsJson: JSON.stringify({
          operation: err.operation,
          reason: err.reason,
          ancestryChain: err.ancestryChain ?? [],
        }),
      },
    });
  };

  // Seed reporting/weekly templates in InMemoryDriveDouble for copyFile
  if (!base.drive.files.has("1b_c-pS0XiAWyP6AdgZdfvqZLvipNP5g3")) {
    base.drive.files.set("1b_c-pS0XiAWyP6AdgZdfvqZLvipNP5g3", {
      id: "1b_c-pS0XiAWyP6AdgZdfvqZLvipNP5g3",
      name: "5 - Templates projets",
      mimeType: "application/vnd.google-apps.folder",
      parents: ["0AH0MevQO5Eh6Uk9PVA"],
    });
  }

  let draftSeq = 1;
  let messagesSentCount = 0;
  const sendAttempts: Array<{ method: string; payload?: unknown }> = [];
  const draftsCreated: RecordedDraftCall[] = [];
  const seededMessages = new Map<string, GmailMessageDetail>();
  const seededAttachments = new Map<string, Buffer>();
  const labelsModified: Array<{
    messageId: string;
    addLabelIds?: string[];
    removeLabelIds?: string[];
  }> = [];

  const recordForbiddenSend = (method: string, payload?: unknown): never => {
    messagesSentCount += 1;
    sendAttempts.push({ method, payload });
    throw new Error(
      `R4.3 Violation: Gmail auto-send via "${method}" is strictly forbidden (Draft-First only).`
    );
  };

  const gmailBase: GmailPort = {
    async listMessages(params) {
      const q = (params.q ?? "").toLowerCase();
      const all = Array.from(seededMessages.values()).filter((m) => {
        if (!q) return true;
        const hay = `${m.subject} ${m.from} ${m.snippet} ${m.textBody}`.toLowerCase();
        // Match at least one quoted or bare token if present, else return all seeded
        const tokens = q
          .replace(/has:attachment|in:anywhere|-label:[^\s]+/gi, "")
          .match(/[a-z0-9@._-]{3,}/gi);
        if (!tokens || tokens.length === 0) return true;
        return tokens.some((t) => hay.includes(t));
      });
      return {
        messages: all
          .slice(0, params.maxResults ?? 50)
          .map((m) => ({ id: m.id, threadId: m.threadId ?? m.id })),
      };
    },
    async getMessage(messageId) {
      const found = seededMessages.get(messageId);
      if (!found) {
        return base.gmail.getMessage(messageId);
      }
      return found;
    },
    async getAttachment({ messageId, attachmentId }) {
      return (
        seededAttachments.get(`${messageId}:${attachmentId}`) ?? Buffer.alloc(0)
      );
    },
    async listLabels() {
      return [{ id: "lbl_processed", name: "GO-Facture-Traitee" }];
    },
    async ensureLabel(name) {
      return { id: `lbl_${name.replace(/[^a-zA-Z0-9]/g, "_")}`, name };
    },
    async modifyMessageLabels(params) {
      labelsModified.push(params);
    },
    async createDraft(params) {
      const maybeAutoSend = params as unknown as {
        send?: boolean;
        autoSend?: boolean;
      };
      if (maybeAutoSend.send === true || maybeAutoSend.autoSend === true) {
        return recordForbiddenSend("gmail.createDraft(send=true)", params);
      }
      const draftId = `draft_${draftSeq++}`;
      const messageId = `msg_${draftSeq}`;
      draftsCreated.push({
        draftId,
        messageId,
        to: params.to,
        cc: params.cc ?? [],
        subject: params.subject,
        textBody: params.textBody,
        htmlBody: params.htmlBody,
        attachments: (params.attachments ?? []).map((a) => ({
          filename: a.filename,
          mimeType: a.mimeType,
          size: a.content.length,
        })),
      });
      return { draftId, messageId };
    },
  };

  const forbiddenSendApiUsers = {
    messages: {
      send: (payload?: unknown) =>
        recordForbiddenSend("gmail.users.messages.send", payload),
    },
    drafts: {
      send: (payload?: unknown) =>
        recordForbiddenSend("gmail.users.drafts.send", payload),
      create: gmailBase.createDraft.bind(gmailBase),
    },
  };

  const gmail = new Proxy(gmailBase, {
    get(target, prop, receiver) {
      if (
        prop === "sendMessage" ||
        prop === "sendEmail" ||
        prop === "sendDraft" ||
        prop === "send"
      ) {
        return (payload?: unknown) =>
          recordForbiddenSend(`gmail.${String(prop)}`, payload);
      }
      if (prop === "api") {
        return { users: forbiddenSendApiUsers };
      }
      if (prop === "users") {
        return forbiddenSendApiUsers;
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  const spreadsheets = new Map<
    string,
    {
      title: string;
      sheets: Array<{ sheetId: number; title: string }>;
      values: unknown[][];
      notes: Array<{
        sheetId: number;
        rowIndex: number;
        columnIndex: number;
        note: string;
      }>;
    }
  >();
  const updateValuesCalls: Array<{
    spreadsheetId: string;
    range: string;
    values: unknown[][];
  }> = [];
  const appendValuesCalls: Array<{
    spreadsheetId: string;
    range: string;
    values: unknown[][];
  }> = [];
  const batchUpdateCalls: Array<{
    spreadsheetId: string;
    requests: Record<string, unknown>[];
  }> = [];
  const updateCellNoteCalls: Array<{
    spreadsheetId: string;
    sheetId: number;
    rowIndex: number;
    columnIndex: number;
    note: string;
  }> = [];
  const addChartCalls: Array<{
    spreadsheetId: string;
    spec: Record<string, unknown>;
  }> = [];
  let chartSeq = 100;

  const ensureSheetEntry = (spreadsheetId: string) => {
    let entry = spreadsheets.get(spreadsheetId);
    if (!entry) {
      entry = {
        title: `Sheet_${spreadsheetId}`,
        sheets: [
          { sheetId: 0, title: "Postes de dépenses" },
          { sheetId: 1, title: "Synthèse" },
        ],
        values: [],
        notes: [],
      };
      spreadsheets.set(spreadsheetId, entry);
    }
    return entry;
  };

  const sheets: SheetsPort = {
    async getSpreadsheet(params) {
      const entry = ensureSheetEntry(params.spreadsheetId);
      return {
        spreadsheetId: params.spreadsheetId,
        properties: { title: entry.title },
        sheets: entry.sheets.map((s) => ({ properties: s })),
      };
    },
    async getValues(params) {
      const entry = ensureSheetEntry(params.spreadsheetId);
      return entry.values;
    },
    async updateValues(params) {
      const entry = ensureSheetEntry(params.spreadsheetId);
      entry.values = params.values;
      updateValuesCalls.push({
        spreadsheetId: params.spreadsheetId,
        range: params.range,
        values: params.values,
      });
    },
    async appendValues(params) {
      const entry = ensureSheetEntry(params.spreadsheetId);
      entry.values.push(...params.values);
      appendValuesCalls.push({
        spreadsheetId: params.spreadsheetId,
        range: params.range,
        values: params.values,
      });
    },
    async batchUpdate(params) {
      const entry = ensureSheetEntry(params.spreadsheetId);
      for (const req of params.requests) {
        const addSheet = req.addSheet as
          | { properties?: { title?: string; sheetId?: number } }
          | undefined;
        if (addSheet?.properties?.title) {
          const title = addSheet.properties.title;
          if (!entry.sheets.some((s) => s.title === title)) {
            entry.sheets.push({
              sheetId: addSheet.properties.sheetId ?? entry.sheets.length + 10,
              title,
            });
          }
        }
      }
      batchUpdateCalls.push(params);
      return {};
    },
    async updateCellNote(params) {
      const entry = ensureSheetEntry(params.spreadsheetId);
      entry.notes.push({
        sheetId: params.sheetId,
        rowIndex: params.rowIndex,
        columnIndex: params.columnIndex,
        note: params.note,
      });
      updateCellNoteCalls.push(params);
    },
    async addChart(params) {
      addChartCalls.push(params);
      return { chartId: chartSeq++ };
    },
  };

  const presentations = new Map<string, Record<string, unknown>>();
  const replaceAllTextCalls: Array<{
    presentationId: string;
    replacements: Array<{ token: string; value: string }>;
  }> = [];
  const replaceShapesWithDriveImageCalls: Array<{
    presentationId: string;
    containsText: string;
    driveFileId: string;
  }> = [];
  const embedSheetsChartCalls: Array<{
    presentationId: string;
    pageObjectId: string;
    spreadsheetId: string;
    chartId: number;
    linkingMode?: string;
  }> = [];
  const updateTableCellsCalls: Array<{
    presentationId: string;
    tableObjectId: string;
  }> = [];
  const slidesBatchUpdateCalls: Array<{
    presentationId: string;
    requests: Record<string, unknown>[];
  }> = [];

  const ensurePresentation = (presentationId: string) => {
    let pres = presentations.get(presentationId);
    if (!pres) {
      pres = {
        presentationId,
        pageSize: {
          width: { magnitude: 9144000, unit: "EMU" },
          height: { magnitude: 5143500, unit: "EMU" },
        },
        slides: [
          {
            objectId: "slide_cover",
            pageElements: [
              {
                objectId: "el_title",
                shape: {
                  text: {
                    textElements: [
                      { textRun: { content: "{{CLIENT}} — {{NOM_JEU}} {{JEU}} {{CODE_PROJET}}" } },
                    ],
                  },
                },
              },
            ],
          },
          {
            objectId: "slide_fortnite",
            pageElements: [
              {
                objectId: "el_fn",
                shape: {
                  text: {
                    textElements: [
                      { textRun: { content: "Chiffres Fortnite {{JOUEURS_UNIQUES}} {{SYNTHESE}} {{VISUAL_1}}" } },
                    ],
                  },
                },
              },
            ],
          },
        ],
      };
      presentations.set(presentationId, pres);
    }
    return pres;
  };

  const slides: SlidesPort = {
    async getPresentation(presentationId) {
      return ensurePresentation(presentationId);
    },
    async batchUpdate(params) {
      const pres = ensurePresentation(params.presentationId);
      const slideList = (pres.slides as Array<{ objectId: string; pageElements?: Array<{ objectId?: string }> }>) ?? [];
      for (const req of params.requests) {
        const delObj = req.deleteObject as { objectId?: string } | undefined;
        if (delObj?.objectId) {
          for (const s of slideList) {
            if (s.pageElements) {
              s.pageElements = s.pageElements.filter(
                (el) => el.objectId !== delObj.objectId
              );
            }
          }
        }
      }
      slidesBatchUpdateCalls.push(params);
      return {};
    },
    async duplicateSlide() {
      return { duplicatedSlideId: `slide_dup_${Date.now()}` };
    },
    async replaceAllText(params) {
      const pres = ensurePresentation(params.presentationId);
      const slideList = (pres.slides as Array<{
        pageElements?: Array<{
          shape?: { text?: { textElements?: Array<{ textRun?: { content?: string } }> } };
        }>;
      }>) ?? [];
      for (const s of slideList) {
        for (const el of s.pageElements ?? []) {
          for (const te of el.shape?.text?.textElements ?? []) {
            if (te.textRun?.content) {
              for (const rep of params.replacements) {
                te.textRun.content = te.textRun.content.split(rep.token).join(rep.value);
              }
            }
          }
        }
      }
      replaceAllTextCalls.push(params);
    },
    async replaceShapesWithDriveImage(params) {
      replaceShapesWithDriveImageCalls.push({
        presentationId: params.presentationId,
        containsText: params.containsText,
        driveFileId: params.driveFileId,
      });
      return { applied: true };
    },
    async embedSheetsChart(params) {
      const pres = ensurePresentation(params.presentationId);
      const slideList = (pres.slides as Array<{
        objectId?: string;
        pageElements?: Array<Record<string, unknown>>;
      }>) ?? [];
      const page = slideList.find((s) => s.objectId === params.pageObjectId);
      if (page) {
        page.pageElements = page.pageElements ?? [];
        page.pageElements.push({
          objectId: `chart_el_${params.chartId}`,
          sheetsChart: {
            spreadsheetId: params.spreadsheetId,
            chartId: params.chartId,
            linkingMode: params.linkingMode ?? "LINKED",
          },
          size: params.elementProperties?.size,
          transform: params.elementProperties?.transform,
        });
      }
      embedSheetsChartCalls.push({
        presentationId: params.presentationId,
        pageObjectId: params.pageObjectId,
        spreadsheetId: params.spreadsheetId,
        chartId: params.chartId,
        linkingMode: params.linkingMode,
      });
    },
    async updateTableCells(params) {
      updateTableCellsCalls.push({
        presentationId: params.presentationId,
        tableObjectId: params.tableObjectId,
      });
    },
  };

  let calSeq = 1;
  let evtSeq = 1;
  const createdCalendars: Array<{ calendarId: string; summary: string }> = [];
  const eventsByCalendar = new Map<string, CalendarEventItem[]>();
  const insertCalls: Array<{ calendarId: string; summary: string; eventId: string }> = [];
  const patchCalls: Array<{ calendarId: string; eventId: string }> = [];
  const deleteCalls: Array<{ calendarId: string; eventId: string }> = [];

  const calendar: CalendarPort = {
    async createSecondaryCalendar(params) {
      const calendarId = `sbx_cal_${calSeq++}`;
      createdCalendars.push({ calendarId, summary: params.summary });
      eventsByCalendar.set(calendarId, []);
      return { calendarId, summary: params.summary };
    },
    async shareCalendar() {
      return { ruleId: `acl_${calSeq}` };
    },
    async listEvents(params) {
      return [...(eventsByCalendar.get(params.calendarId) ?? [])];
    },
    async insertEvent(params) {
      const eventId = `evt_${evtSeq++}`;
      const list = eventsByCalendar.get(params.calendarId) ?? [];
      list.push({
        id: eventId,
        summary: params.event.summary,
        description: params.event.description,
        start: params.event.start,
        end: params.event.end,
        status: "confirmed",
      });
      eventsByCalendar.set(params.calendarId, list);
      insertCalls.push({
        calendarId: params.calendarId,
        summary: params.event.summary,
        eventId,
      });
      return { eventId };
    },
    async patchEvent(params) {
      const list = eventsByCalendar.get(params.calendarId) ?? [];
      const found = list.find((e) => e.id === params.eventId);
      if (found) {
        if (params.event.summary !== undefined) found.summary = params.event.summary;
        if (params.event.description !== undefined)
          found.description = params.event.description;
        if (params.event.start !== undefined) found.start = params.event.start;
        if (params.event.end !== undefined) found.end = params.event.end;
      }
      patchCalls.push({ calendarId: params.calendarId, eventId: params.eventId });
      return { eventId: params.eventId };
    },
    async deleteEvent(params) {
      const list = eventsByCalendar.get(params.calendarId) ?? [];
      eventsByCalendar.set(
        params.calendarId,
        list.filter((e) => e.id !== params.eventId)
      );
      deleteCalls.push({ calendarId: params.calendarId, eventId: params.eventId });
    },
  };

  return {
    userEmail: base.userEmail,
    drive: base.drive,
    sheets,
    slides,
    gmail,
    calendar,
    gmailLog: {
      draftsCreated,
      get messagesSentCount() {
        return messagesSentCount;
      },
      sendAttempts,
      labelsModified,
      seedMessage(msg, attachmentContents = {}) {
        seededMessages.set(msg.id, msg);
        for (const [attId, buf] of Object.entries(attachmentContents)) {
          seededAttachments.set(`${msg.id}:${attId}`, buf);
        }
      },
      clearMessages() {
        seededMessages.clear();
        seededAttachments.clear();
      },
    },
    sheetsLog: {
      spreadsheets,
      updateValuesCalls,
      appendValuesCalls,
      batchUpdateCalls,
      updateCellNoteCalls,
      addChartCalls,
      seedBudgetSheet(spreadsheetId, rows) {
        const headerRow = [
          "Catégorie",
          "Objet",
          "Réalisé par",
          "Type",
          "Qté Vente",
          "Jours Vente",
          "PU Vente",
          "Total Vente",
          "PU Pré-op",
          "Total Pré-op",
          "",
          "",
          "",
          "",
          "",
          "Qté Post-Op",
          "Jours Post-Op",
          "Coût Unit. Post-Op",
          "Total Post-Op",
        ];
        const matrix: unknown[][] = [headerRow];
        for (const r of rows) {
          matrix.push([
            "PROD",
            r.objet,
            "Prestataire",
            "Externe",
            1,
            1,
            0,
            0,
            0,
            0,
            "",
            "",
            "",
            "",
            "",
            r.qty ?? 1,
            r.days ?? 1,
            r.unitCost ?? 0,
            r.totalHt ?? 0,
          ]);
        }
        spreadsheets.set(spreadsheetId, {
          title: `Budget_${spreadsheetId}`,
          sheets: [{ sheetId: 0, title: "Postes de dépenses" }],
          values: matrix,
          notes: [],
        });
      },
    },
    slidesLog: {
      presentations,
      replaceAllTextCalls,
      replaceShapesWithDriveImageCalls,
      embedSheetsChartCalls,
      updateTableCellsCalls,
      batchUpdateCalls: slidesBatchUpdateCalls,
    },
    calendarLog: {
      createdCalendars,
      eventsByCalendar,
      insertCalls,
      patchCalls,
      deleteCalls,
    },
  };
}

export interface ConfigurableGeminiDouble extends GeminiPort {
  setNextInvoiceExtraction: (override: Partial<InvoiceExtractionOutput> | null) => void;
  setNextVeilleOutput: (override: RetroVeilleOutput | null) => void;
  setNextInfluenceOutput: (override: Partial<InfluenceVisionOutput> | null) => void;
}

export function createConfigurableGeminiDouble(): ConfigurableGeminiDouble {
  const base = createInMemoryGeminiDouble();
  let invoiceOverride: Partial<InvoiceExtractionOutput> | null = null;
  let veilleOverride: RetroVeilleOutput | null = null;
  let influenceOverride: Partial<InfluenceVisionOutput> | null = null;

  return {
    ping: () => base.ping(),
    setNextInvoiceExtraction(override) {
      invoiceOverride = override;
    },
    setNextVeilleOutput(override) {
      veilleOverride = override;
    },
    setNextInfluenceOutput(override) {
      influenceOverride = override;
    },
    async extractInvoiceFromPdf(input) {
      const def = await base.extractInvoiceFromPdf(input);
      if (!invoiceOverride) {
        return {
          ...def,
          codeProjetDetecte: input.projectContext.codeProjet,
          extractedRawTextSnippet: `CP ${input.projectContext.codeProjet}`,
        };
      }
      const nextCp =
        invoiceOverride.codeProjetDetecte !== undefined
          ? invoiceOverride.codeProjetDetecte
          : input.projectContext.codeProjet;
      return {
        ...def,
        ...invoiceOverride,
        codeProjetDetecte: nextCp,
        extractedRawTextSnippet:
          invoiceOverride.extractedRawTextSnippet ??
          (nextCp ? `CP ${nextCp}` : ""),
      };
    },
    async analyzeRetroplanningVeille(input) {
      if (veilleOverride) return veilleOverride;
      return base.analyzeRetroplanningVeille(input);
    },
    async extractInfluenceMetricsFromImage(input) {
      const def = await base.extractInfluenceMetricsFromImage(input);
      if (!influenceOverride) return def;
      return { ...def, ...influenceOverride };
    },
  };
}

export interface IntegrationHarness {
  prisma: InMemoryPrismaClient;
  google: TrackedGoogleDouble;
  gemini: ConfigurableGeminiDouble;
  setSessionUser: (user: { id: string } | null) => void;
  setStrictAuth: (enabled: boolean) => void;
  createUser: (params: {
    email: string;
    name?: string;
    role?: "ADMIN" | "CHEF_DE_PROJET" | "COMPTA" | "MEMBER";
    jobTitle?: string;
  }) => Promise<{ id: string; email: string; name: string; role: string }>;
  seedGoogleConnection: (params?: { userId?: string; userEmail?: string; expired?: boolean }) => Promise<void>;
  seedGeminiKey: (apiKey?: string) => Promise<void>;
  teardown: () => void;
}

export function setupIntegrationHarness(options?: {
  respectCredentials?: boolean;
  strictAuth?: boolean;
}): IntegrationHarness {
  const prisma = getSharedInMemoryPrisma();
  prisma.__reset();
  getCookieMap().clear();
  clearSandboxCacheForTests();
  clearOAuthRefreshLockForTests();

  if (!process.env.APP_ENCRYPTION_KEY) {
    process.env.APP_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    clearCryptoKeyCacheForTests();
  }

  const origHarness = process.env.TEST_BOUNDARY_HARNESS;
  const origRequireAuth = process.env.REQUIRE_AUTH;
  const origSandboxMode = process.env.SANDBOX_MODE;
  const origKrispSecret = process.env.KRISP_WEBHOOK_SECRET;

  process.env.TEST_BOUNDARY_HARNESS = "1";
  process.env.SANDBOX_MODE = "true";
  if (options?.strictAuth) {
    process.env.REQUIRE_AUTH = "1";
  } else {
    delete process.env.REQUIRE_AUTH;
  }

  const google = createTrackedGoogleDouble(prisma);
  const gemini = createConfigurableGeminiDouble();

  globalThis.__GO_TEST_BOUNDARY__ = {
    respectCredentials: options?.respectCredentials ?? false,
    googleGateway: google,
    geminiClient: gemini,
  };

  return {
    prisma,
    google,
    gemini,
    setSessionUser(user) {
      const map = getCookieMap();
      if (!user) {
        map.delete(USER_SESSION_COOKIE);
      } else {
        map.set(USER_SESSION_COOKIE, encodeSessionToken(user.id));
      }
    },
    setStrictAuth(enabled) {
      if (enabled) {
        process.env.REQUIRE_AUTH = "1";
      } else {
        delete process.env.REQUIRE_AUTH;
      }
    },
    async createUser(params) {
      const created = await prisma.user.create({
        data: {
          email: params.email.toLowerCase(),
          name: params.name ?? params.email.split("@")[0] ?? "User",
          role: params.role ?? "MEMBER",
          jobTitle: params.jobTitle ?? null,
        },
      });
      return {
        id: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
      };
    },
    async seedGoogleConnection(params) {
      await prisma.googleConnection.create({
        data: {
          userId: params?.userId ?? null,
          userEmail: params?.userEmail ?? "workspace@gamersorigin.com",
          accessTokenEnc: encryptSecret("fake-access-token"),
          refreshTokenEnc: encryptSecret("fake-refresh-token"),
          expiresAt: params?.expired
            ? new Date(Date.now() - 60_000)
            : new Date(Date.now() + 3600_000),
          scope: "https://www.googleapis.com/auth/drive",
        },
      });
    },
    async seedGeminiKey(apiKey = "AIzaTestKeyForIntegrationSuite123") {
      await prisma.appSetting.upsert({
        where: { key: "GEMINI_API_KEY" },
        update: { valueEnc: encryptSecret(apiKey), isSecret: true },
        create: {
          key: "GEMINI_API_KEY",
          valueEnc: encryptSecret(apiKey),
          isSecret: true,
        },
      });
    },
    teardown() {
      getCookieMap().clear();
      globalThis.__GO_TEST_BOUNDARY__ = undefined;
      if (origHarness === undefined) delete process.env.TEST_BOUNDARY_HARNESS;
      else process.env.TEST_BOUNDARY_HARNESS = origHarness;
      if (origRequireAuth === undefined) delete process.env.REQUIRE_AUTH;
      else process.env.REQUIRE_AUTH = origRequireAuth;
      if (origSandboxMode === undefined) delete process.env.SANDBOX_MODE;
      else process.env.SANDBOX_MODE = origSandboxMode;
      if (origKrispSecret === undefined) delete process.env.KRISP_WEBHOOK_SECRET;
      else process.env.KRISP_WEBHOOK_SECRET = origKrispSecret;
    },
  };
}

export function jsonRequest(
  url: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: unknown,
  headers?: Record<string, string>
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

export function formDataRequest(
  url: string,
  formData: FormData,
  headers?: Record<string, string>
): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    body: formData,
    headers,
  });
}

export function createMinimalPdfBuffer(lines: string[]): Buffer {
  const escapedLines = lines
    .map((line) =>
      line
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)")
    )
    .map((escaped, idx) =>
      idx === 0 ? `(${escaped}) Tj` : `0 -14 Td (${escaped}) Tj`
    )
    .join("\n");
  const stream = `BT\n/F1 12 Tf\n72 720 Td\n${escapedLines}\nET`;
  const pdf = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj",
    `4 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >>`,
    "stream",
    stream,
    "endstream",
    "endobj",
    "%%EOF",
  ].join("\n");
  return Buffer.from(pdf, "utf8");
}

export function createMinimalPngBuffer(): Buffer {
  // 8-byte PNG signature + 25-byte minimal IHDR chunk
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde,
  ]);
}

export async function createBudgetXlsxBuffer(
  lines: Array<{
    category: string;
    objet: string;
    realisePar?: string;
    expenseType?: string;
    saleQty?: number;
    saleDays?: number;
    saleUnitPrice?: number;
    saleTotalHt?: number;
    preOpUnitCost?: number;
    preOpTotalHt?: number;
    postOpQty?: number;
    postOpDays?: number;
    postOpUnitCost?: number;
    postOpTotalHt?: number;
  }>
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Postes de dépenses");
  ws.addRow([
    "Prix de vente",
    "",
    "",
    "",
    "",
    "",
    "Coûts réels pré-op",
    "",
    "",
    "Coûts réels post-op",
    "",
    "",
    "",
  ]);
  ws.addRow([
    "Objet",
    "Réalisé par",
    "Quantité",
    "Jours",
    "Prix / u",
    "Prix",
    "Type de dépense",
    "Coût réel / u",
    "Coût réel",
    "Quantité",
    "Jours",
    "Coût réel / u",
    "Coût réel",
  ]);
  for (const l of lines) {
    ws.addRow([l.category.toUpperCase()]);
    ws.addRow([
      l.objet,
      l.realisePar ?? "Prestataire",
      l.saleQty ?? 1,
      l.saleDays ?? 1,
      l.saleUnitPrice ?? l.saleTotalHt ?? 0,
      l.saleTotalHt ?? 0,
      l.expenseType ?? "Externe",
      l.preOpUnitCost ?? l.preOpTotalHt ?? 0,
      l.preOpTotalHt ?? 0,
      l.postOpQty ?? 0,
      l.postOpDays ?? 0,
      l.postOpUnitCost ?? 0,
      l.postOpTotalHt ?? 0,
    ]);
  }
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}

export async function createFortniteXlsxBuffer(
  rows: Array<{
    date: string;
    uniquePlayers: number;
    sessions: number;
    avgPlaytimeSec: number;
    retentionD1?: number;
    peakConcurrent: number;
  }>
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Fortnite");
  ws.addRow([
    "Date",
    "Unique Players",
    "Plays",
    "Average Playtime (Minutes)",
    "D1 Retention",
    "Peak Concurrent Players",
  ]);
  for (const r of rows) {
    ws.addRow([
      r.date,
      r.uniquePlayers,
      r.sessions,
      Number((r.avgPlaytimeSec / 60).toFixed(2)),
      r.retentionD1 ?? 0.25,
      r.peakConcurrent,
    ]);
  }
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}
