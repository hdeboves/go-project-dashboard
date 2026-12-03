import { AsyncLocalStorage } from "node:async_hooks";
import type { PrismaClient } from "@prisma/client";

type Row = Record<string, unknown>;

interface RelationDef {
  type: "one" | "many";
  targetModel: ModelName;
  localField: string;
  foreignField: string;
  onDelete?: "Cascade" | "SetNull" | "NoAction";
  /** True for inverse 1:1 relations where the FK column lives on targetModel. */
  isInverse?: boolean;
}

interface ModelSchema {
  defaults: () => Row;
  uniques: (string | readonly string[])[];
  hasUpdatedAt?: boolean;
  relations: Record<string, RelationDef>;
}

type ModelName =
  | "appSetting"
  | "googleConnection"
  | "user"
  | "projectMember"
  | "categoryTemplate"
  | "project"
  | "driveNode"
  | "syncStatus"
  | "budgetLine"
  | "quote"
  | "invoice"
  | "vendor"
  | "retroTask"
  | "retroProposal"
  | "retroSnapshot"
  | "calendarRule"
  | "calendarEvent"
  | "weeklyReport"
  | "reportingRawFile"
  | "fortniteMetric"
  | "influenceMetric"
  | "verbatim"
  | "auditLog"
  | "meetingNote"
  | "notification"
  | "notificationRead"
  | "backupSnapshot";

const MODEL_NAMES: readonly ModelName[] = [
  "appSetting",
  "googleConnection",
  "user",
  "projectMember",
  "categoryTemplate",
  "project",
  "driveNode",
  "syncStatus",
  "budgetLine",
  "quote",
  "invoice",
  "vendor",
  "retroTask",
  "retroProposal",
  "retroSnapshot",
  "calendarRule",
  "calendarEvent",
  "weeklyReport",
  "reportingRawFile",
  "fortniteMetric",
  "influenceMetric",
  "verbatim",
  "auditLog",
  "meetingNote",
  "notification",
  "notificationRead",
  "backupSnapshot",
];

const SCHEMA: Record<ModelName, ModelSchema> = {
  appSetting: {
    defaults: () => ({ isSecret: true }),
    uniques: ["id", "key"],
    hasUpdatedAt: true,
    relations: {},
  },
  googleConnection: {
    defaults: () => ({ userId: null, refreshTokenEnc: null }),
    uniques: ["id", "userEmail"],
    hasUpdatedAt: true,
    relations: {
      user: {
        type: "one",
        targetModel: "user",
        localField: "userId",
        foreignField: "id",
      },
    },
  },
  user: {
    defaults: () => ({
      jobTitle: null,
      role: "MEMBER",
      avatarId: "gamer-cat",
      avatarBg: "#FDE68A",
      lastActiveProjectId: null,
    }),
    uniques: ["id", "email"],
    hasUpdatedAt: true,
    relations: {
      googleConnections: {
        type: "many",
        targetModel: "googleConnection",
        localField: "id",
        foreignField: "userId",
        onDelete: "Cascade",
      },
      ownedProjects: {
        type: "many",
        targetModel: "project",
        localField: "id",
        foreignField: "ownerId",
        onDelete: "SetNull",
      },
      memberships: {
        type: "many",
        targetModel: "projectMember",
        localField: "id",
        foreignField: "userId",
        onDelete: "Cascade",
      },
      uploadedInvoices: {
        type: "many",
        targetModel: "invoice",
        localField: "id",
        foreignField: "uploadedById",
        onDelete: "SetNull",
      },
      assignedTasks: {
        type: "many",
        targetModel: "retroTask",
        localField: "id",
        foreignField: "ownerUserId",
        onDelete: "SetNull",
      },
      notificationReads: {
        type: "many",
        targetModel: "notificationRead",
        localField: "id",
        foreignField: "userId",
        onDelete: "Cascade",
      },
    },
  },
  projectMember: {
    defaults: () => ({ role: "VIEWER" }),
    uniques: ["id", ["projectId", "userId"]],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      user: {
        type: "one",
        targetModel: "user",
        localField: "userId",
        foreignField: "id",
      },
    },
  },
  categoryTemplate: {
    defaults: () => ({
      budgetLinesJson: "[]",
      retroTasksJson: "[]",
      weeklyTemplateJson: "{}",
    }),
    uniques: ["id", "category"],
    hasUpdatedAt: true,
    relations: {},
  },
  project: {
    defaults: () => ({
      category: "JEU",
      ownerId: null,
      isArchived: false,
      archivedAt: null,
      archivedById: null,
      isSandbox: true,
      nextInvoiceSeq: 0,
      driveInternalRootId: null,
      driveExternalRootId: null,
      budgetSheetId: null,
      retroplanningSheetId: null,
      reportingSheetId: null,
      weeklyTemplateSlidesId: null,
      reportingTemplateSlidesId: null,
      gmailLabelId: null,
      gmailMatchRulesJson: "{}",
      calendarId: null,
      brandKitJson: "{}",
      talentsJson: "[]",
      ficheJson: "{}",
    }),
    uniques: ["id", ["codeProjet", "client", "nomJeu"]],
    hasUpdatedAt: true,
    relations: {
      owner: {
        type: "one",
        targetModel: "user",
        localField: "ownerId",
        foreignField: "id",
      },
      members: {
        type: "many",
        targetModel: "projectMember",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      driveNodes: {
        type: "many",
        targetModel: "driveNode",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      syncStatuses: {
        type: "many",
        targetModel: "syncStatus",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      budgetLines: {
        type: "many",
        targetModel: "budgetLine",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      quotes: {
        type: "many",
        targetModel: "quote",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      invoices: {
        type: "many",
        targetModel: "invoice",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      retroTasks: {
        type: "many",
        targetModel: "retroTask",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      retroProposals: {
        type: "many",
        targetModel: "retroProposal",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      retroSnapshots: {
        type: "many",
        targetModel: "retroSnapshot",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      calendarRules: {
        type: "many",
        targetModel: "calendarRule",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      calendarEvents: {
        type: "many",
        targetModel: "calendarEvent",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      weeklyReports: {
        type: "many",
        targetModel: "weeklyReport",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      reportingRawFiles: {
        type: "many",
        targetModel: "reportingRawFile",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      fortniteMetrics: {
        type: "many",
        targetModel: "fortniteMetric",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      influenceMetrics: {
        type: "many",
        targetModel: "influenceMetric",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      verbatims: {
        type: "many",
        targetModel: "verbatim",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      meetingNotes: {
        type: "many",
        targetModel: "meetingNote",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      notifications: {
        type: "many",
        targetModel: "notification",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
      auditLogs: {
        type: "many",
        targetModel: "auditLog",
        localField: "id",
        foreignField: "projectId",
        onDelete: "Cascade",
      },
    },
  },
  driveNode: {
    defaults: () => ({
      driveFileId: null,
      parentNodeId: null,
      isFolder: true,
      mimeType: null,
      isExtEligible: false,
      extMirrorFileId: null,
      lastSyncedAt: null,
      internalModifiedAt: null,
      contentHash: null,
    }),
    uniques: ["id"],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      parent: {
        type: "one",
        targetModel: "driveNode",
        localField: "parentNodeId",
        foreignField: "id",
      },
      children: {
        type: "many",
        targetModel: "driveNode",
        localField: "id",
        foreignField: "parentNodeId",
        onDelete: "SetNull",
      },
      syncStatus: {
        type: "one",
        targetModel: "syncStatus",
        localField: "id",
        foreignField: "driveNodeId",
        onDelete: "Cascade",
        isInverse: true,
      },
    },
  },
  syncStatus: {
    defaults: () => ({
      validationStatus: "BROUILLON_INTERNE",
      driftDetected: false,
      lastExtSyncAt: null,
      allowPermanentExtSync: false,
    }),
    uniques: ["id", "driveNodeId"],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      driveNode: {
        type: "one",
        targetModel: "driveNode",
        localField: "driveNodeId",
        foreignField: "id",
      },
    },
  },
  budgetLine: {
    defaults: () => ({
      realisePar: null,
      expenseType: "Externe",
      saleQty: 1,
      saleDays: 1,
      saleUnitPrice: 0,
      saleTotalHt: 0,
      preOpUnitCost: 0,
      preOpTotalHt: 0,
      postOpQty: 0,
      postOpDays: 0,
      postOpUnitCost: 0,
      postOpTotalHt: 0,
      marginPct: null,
      sheetRowIndex: null,
      invoiceNumbersNote: null,
    }),
    uniques: ["id"],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      quotes: {
        type: "many",
        targetModel: "quote",
        localField: "id",
        foreignField: "budgetLineId",
        onDelete: "SetNull",
      },
      invoices: {
        type: "many",
        targetModel: "invoice",
        localField: "id",
        foreignField: "budgetLineId",
        onDelete: "SetNull",
      },
    },
  },
  quote: {
    defaults: () => ({
      budgetLineId: null,
      description: null,
      issueDate: null,
      validUntil: null,
      amountHt: 0,
      tvaAmount: 0,
      amountTtc: 0,
      status: "EN_ATTENTE",
      originalFilename: null,
      localPdfPath: null,
      pdfData: null,
      driveFileId: null,
      notes: null,
    }),
    uniques: ["id"],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      budgetLine: {
        type: "one",
        targetModel: "budgetLine",
        localField: "budgetLineId",
        foreignField: "id",
      },
      invoices: {
        type: "many",
        targetModel: "invoice",
        localField: "id",
        foreignField: "quoteId",
        onDelete: "SetNull",
      },
    },
  },
  invoice: {
    defaults: () => ({
      uploadedById: null,
      budgetLineId: null,
      quoteId: null,
      gmailMessageId: null,
      renamedFilename: null,
      driveFileId: null,
      vendorName: null,
      invoiceNumber: null,
      supplierInvoiceNumber: null,
      invoiceDate: null,
      amountHt: 0,
      tvaAmount: 0,
      amountTtc: 0,
      invoiceType: "UNIQUE",
      prestationLabel: null,
      detectedCodeProjet: null,
      projectCodesJson: "[]",
      vigilanceDriveFileId: null,
      vigilanceFilename: null,
      vigilancePdfData: null,
      pdfData: null,
      cpConflict: false,
      status: "PENDING_VALIDATION",
      pennylaneDraftId: null,
      extractedJson: "{}",
      stepDriveDone: false,
      stepSheetDone: false,
      stepGmailDone: false,
    }),
    uniques: ["id"],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      uploadedBy: {
        type: "one",
        targetModel: "user",
        localField: "uploadedById",
        foreignField: "id",
      },
      budgetLine: {
        type: "one",
        targetModel: "budgetLine",
        localField: "budgetLineId",
        foreignField: "id",
      },
      quote: {
        type: "one",
        targetModel: "quote",
        localField: "quoteId",
        foreignField: "id",
      },
    },
  },
  vendor: {
    defaults: () => ({
      email: null,
      siret: null,
      category: null,
      vigilanceDriveFileId: null,
      vigilanceFilename: null,
      vigilanceIssuedAt: null,
      vigilanceExpiresAt: null,
    }),
    uniques: ["id", "normalizedName"],
    hasUpdatedAt: true,
    relations: {},
  },
  retroTask: {
    defaults: () => ({
      etape: null,
      owner: null,
      ownerUserId: null,
      startDate: null,
      endDate: null,
      status: "A_FAIRE",
      sheetRowIndex: null,
      sortOrder: 1000,
      detailsJson: "{}",
      isMilestone: false,
      milestoneType: null,
    }),
    uniques: ["id"],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      ownerUser: {
        type: "one",
        targetModel: "user",
        localField: "ownerUserId",
        foreignField: "id",
      },
      proposals: {
        type: "many",
        targetModel: "retroProposal",
        localField: "id",
        foreignField: "retroTaskId",
        onDelete: "SetNull",
      },
      calendarEvents: {
        type: "many",
        targetModel: "calendarEvent",
        localField: "id",
        foreignField: "retroTaskId",
        onDelete: "Cascade",
      },
    },
  },
  retroProposal: {
    defaults: () => ({
      retroTaskId: null,
      sourceRef: null,
      evidenceQuote: null,
      proposedStatus: null,
      proposedStartDate: null,
      proposedEndDate: null,
      deltaDays: 0,
      confidence: 0.8,
      status: "PENDING",
    }),
    uniques: ["id"],
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      retroTask: {
        type: "one",
        targetModel: "retroTask",
        localField: "retroTaskId",
        foreignField: "id",
      },
    },
  },
  retroSnapshot: {
    defaults: () => ({ driveFileId: null }),
    uniques: ["id"],
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
    },
  },
  calendarRule: {
    defaults: () => ({ descriptionTemplate: null }),
    uniques: ["id"],
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      calendarEvents: {
        type: "many",
        targetModel: "calendarEvent",
        localField: "id",
        foreignField: "calendarRuleId",
        onDelete: "SetNull",
      },
    },
  },
  calendarEvent: {
    defaults: () => ({
      retroTaskId: null,
      calendarRuleId: null,
      googleEventId: null,
      status: "SCHEDULED",
    }),
    uniques: ["id"],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      retroTask: {
        type: "one",
        targetModel: "retroTask",
        localField: "retroTaskId",
        foreignField: "id",
      },
      calendarRule: {
        type: "one",
        targetModel: "calendarRule",
        localField: "calendarRuleId",
        foreignField: "id",
      },
    },
  },
  weeklyReport: {
    defaults: () => ({
      slidesFileId: null,
      gmailDraftId: null,
      collectedTasksJson: "[]",
      visualsDriveIdsJson: "[]",
      nextStepsClientJson: "[]",
      nextStepsGoJson: "[]",
      status: "DRAFT",
    }),
    uniques: ["id"],
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
    },
  },
  reportingRawFile: {
    defaults: () => ({
      talentName: null,
      platform: null,
      driveFileId: null,
      localPreviewPath: null,
      processed: false,
    }),
    uniques: ["id"],
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      fortniteMetrics: {
        type: "many",
        targetModel: "fortniteMetric",
        localField: "id",
        foreignField: "rawFileId",
        onDelete: "SetNull",
      },
      influenceMetrics: {
        type: "many",
        targetModel: "influenceMetric",
        localField: "id",
        foreignField: "rawFileId",
        onDelete: "SetNull",
      },
    },
  },
  fortniteMetric: {
    defaults: () => ({
      rawFileId: null,
      uniquePlayers: 0,
      sessions: 0,
      avgPlaytimeSec: 0,
      retentionD1: null,
      peakConcurrent: 0,
    }),
    uniques: ["id"],
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      rawFile: {
        type: "one",
        targetModel: "reportingRawFile",
        localField: "rawFileId",
        foreignField: "id",
      },
    },
  },
  influenceMetric: {
    defaults: () => ({
      rawFileId: null,
      contentUrl: null,
      sparkCode: null,
      publishedAt: null,
      views: null,
      likes: null,
      comments: null,
      shares: null,
      reposts: null,
      saves: null,
      engagementRate: null,
      confidenceJson: null,
      verifiedByHuman: false,
    }),
    uniques: ["id"],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      rawFile: {
        type: "one",
        targetModel: "reportingRawFile",
        localField: "rawFileId",
        foreignField: "id",
      },
    },
  },
  verbatim: {
    defaults: () => ({
      talentName: null,
      likesCount: 0,
      selectedForSlides: false,
    }),
    uniques: ["id"],
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
    },
  },
  auditLog: {
    defaults: () => ({
      projectId: null,
      targetId: null,
      detailsJson: "{}",
    }),
    uniques: ["id"],
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
    },
  },
  meetingNote: {
    defaults: () => ({
      source: "KRISP_WEBHOOK",
      externalId: null,
      durationMinutes: null,
      participantsJson: "[]",
      keyDecisionsJson: "[]",
      actionItemsJson: "[]",
      convertedActionIndexesJson: "[]",
      rawTranscript: null,
      driveFileId: null,
      driveFileName: null,
      driveWebViewLink: null,
      driveFolderCode: "002.3",
      status: "SAVED_TO_DRIVE",
    }),
    uniques: ["id"],
    hasUpdatedAt: true,
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
    },
  },
  notification: {
    defaults: () => ({
      projectId: null,
      type: "KRISP_CR",
      actionUrl: null,
      driveUrl: null,
      read: false,
    }),
    uniques: ["id"],
    relations: {
      project: {
        type: "one",
        targetModel: "project",
        localField: "projectId",
        foreignField: "id",
      },
      reads: {
        type: "many",
        targetModel: "notificationRead",
        localField: "id",
        foreignField: "notificationId",
        onDelete: "Cascade",
      },
    },
  },
  notificationRead: {
    defaults: () => ({
      readAt: new Date(),
    }),
    uniques: ["id", ["notificationId", "userId"]],
    relations: {
      notification: {
        type: "one",
        targetModel: "notification",
        localField: "notificationId",
        foreignField: "id",
      },
      user: {
        type: "one",
        targetModel: "user",
        localField: "userId",
        foreignField: "id",
      },
    },
  },
  backupSnapshot: {
    defaults: () => ({
      trigger: "MANUAL",
      executionId: null,
      status: "COMPLETED",
      projectsCount: 0,
      usersCount: 0,
      invoicesCount: 0,
      quotesCount: 0,
      sizeBytes: 0,
      createdBy: "system",
    }),
    uniques: ["id", "executionId"],
    relations: {},
  },
};

function cloneValue<T>(val: T): T {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return new Date(val.getTime()) as unknown as T;
  if (val instanceof Uint8Array) return new Uint8Array(val) as unknown as T;
  if (Array.isArray(val)) return val.map((item) => cloneValue(item)) as unknown as T;
  if (typeof val === "object") {
    const out: Row = {};
    for (const [k, v] of Object.entries(val as Row)) {
      out[k] = cloneValue(v);
    }
    return out as T;
  }
  return val;
}

function valuesEqual(a: unknown, b: unknown, insensitive = false): boolean {
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }
  if (a instanceof Date && typeof b === "string") {
    const parsed = Date.parse(b);
    return !Number.isNaN(parsed) && a.getTime() === parsed;
  }
  if (typeof a === "string" && b instanceof Date) {
    const parsed = Date.parse(a);
    return !Number.isNaN(parsed) && parsed === b.getTime();
  }
  if (insensitive && typeof a === "string" && typeof b === "string") {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

function toDistinctKey(row: Row, fields: string[]): string {
  return JSON.stringify(
    fields.map((f) => {
      const v = row[f];
      if (v instanceof Date) return { __date: v.getTime() };
      if (v === undefined) return { __undef: true };
      if (v instanceof Uint8Array) return { __bytes: Array.from(v) };
      return v;
    })
  );
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (a instanceof Date) return a.getTime() - new Date(String(b)).getTime();
  if (b instanceof Date) return new Date(String(a)).getTime() - b.getTime();
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") {
    return a === b ? 0 : a ? 1 : -1;
  }
  return String(a).localeCompare(String(b));
}

function isPlainObject(v: unknown): v is Row {
  return (
    typeof v === "object" &&
    v !== null &&
    !(v instanceof Date) &&
    !(v instanceof Uint8Array) &&
    !Array.isArray(v)
  );
}

export class InMemoryPrismaStore {
  tables: Record<ModelName, Row[]> = {
    appSetting: [],
    googleConnection: [],
    user: [],
    projectMember: [],
    categoryTemplate: [],
    project: [],
    driveNode: [],
    syncStatus: [],
    budgetLine: [],
    quote: [],
    invoice: [],
    vendor: [],
    retroTask: [],
    retroProposal: [],
    retroSnapshot: [],
    calendarRule: [],
    calendarEvent: [],
    weeklyReport: [],
    reportingRawFile: [],
    fortniteMetric: [],
    influenceMetric: [],
    verbatim: [],
    auditLog: [],
    meetingNote: [],
    notification: [],
    notificationRead: [],
    backupSnapshot: [],
  };

  private seq = 1;
  private timeTick = 0;

  nextId(model: ModelName): string {
    return `c_${model}_${this.seq++}`;
  }

  nextNow(): Date {
    // Monotonic timestamp progression so createdAt ordering tests stay deterministic even within 1ms
    return new Date(Date.now() + this.timeTick++);
  }

  reset(): void {
    for (const m of MODEL_NAMES) {
      this.tables[m] = [];
    }
    this.seq = 1;
    this.timeTick = 0;
  }

  snapshot(): Record<ModelName, Row[]> {
    const snap = {} as Record<ModelName, Row[]>;
    for (const m of MODEL_NAMES) {
      snap[m] = this.tables[m].map((r) => cloneValue(r));
    }
    return snap;
  }

  restore(snap: Record<ModelName, Row[]>): void {
    for (const m of MODEL_NAMES) {
      this.tables[m] = snap[m].map((r) => cloneValue(r));
    }
  }
}

class InMemoryDelegate {
  constructor(
    private readonly model: ModelName,
    private readonly store: InMemoryPrismaStore,
    private readonly engine: InMemoryPrismaEngine
  ) {}

  async findUnique(args: {
    where: Row;
    include?: Row;
    select?: Row;
  }): Promise<Row | null> {
    const flatWhere = this.flattenUniqueWhere(args.where);
    const match = this.store.tables[this.model].find((r) =>
      this.engine.matchesWhere(this.model, r, flatWhere)
    );
    return match ? this.engine.projectRow(this.model, match, args) : null;
  }

  async findUniqueOrThrow(args: {
    where: Row;
    include?: Row;
    select?: Row;
  }): Promise<Row> {
    const found = await this.findUnique(args);
    if (!found) {
      const err = new Error(`No ${this.model} found`);
      (err as unknown as { code: string }).code = "P2025";
      throw err;
    }
    return found;
  }

  async findFirst(args?: {
    where?: Row;
    orderBy?: Row | Row[];
    distinct?: string | string[];
    skip?: number;
    include?: Row;
    select?: Row;
  }): Promise<Row | null> {
    const list = await this.findMany({ ...args, take: 1 });
    return list[0] ?? null;
  }

  async findFirstOrThrow(args?: {
    where?: Row;
    orderBy?: Row | Row[];
    distinct?: string | string[];
    skip?: number;
    include?: Row;
    select?: Row;
  }): Promise<Row> {
    const found = await this.findFirst(args);
    if (!found) {
      const err = new Error(`No ${this.model} found`);
      (err as unknown as { code: string }).code = "P2025";
      throw err;
    }
    return found;
  }

  async findMany(args?: {
    where?: Row;
    orderBy?: Row | Row[];
    distinct?: string | string[];
    skip?: number;
    take?: number;
    include?: Row;
    select?: Row;
  }): Promise<Row[]> {
    let rows = this.store.tables[this.model].filter((r) =>
      args?.where ? this.engine.matchesWhere(this.model, r, args.where) : true
    );
    if (args?.orderBy) {
      rows = this.engine.sortRows(this.model, rows, args.orderBy);
    }
    if (args?.distinct !== undefined) {
      const distinctFields = Array.isArray(args.distinct)
        ? args.distinct
        : [args.distinct];
      if (distinctFields.length > 0) {
        const seen = new Set<string>();
        rows = rows.filter((r) => {
          const key = toDistinctKey(r, distinctFields);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      }
    }
    const start = args?.skip ?? 0;
    const end = args?.take !== undefined ? start + args.take : undefined;
    const sliced = rows.slice(start, end);
    return sliced.map((r) => this.engine.projectRow(this.model, r, args));
  }

  async create(args: {
    data: Row;
    include?: Row;
    select?: Row;
  }): Promise<Row> {
    const created = this.engine.insertRow(this.model, args.data);
    return this.engine.projectRow(this.model, created, args);
  }

  async createMany(args: {
    data: Row | Row[];
    skipDuplicates?: boolean;
  }): Promise<{ count: number }> {
    const items = Array.isArray(args.data) ? args.data : [args.data];
    let count = 0;
    for (const item of items) {
      try {
        this.engine.insertRow(this.model, item);
        count++;
      } catch (err) {
        if (
          args.skipDuplicates &&
          (err as { code?: string })?.code === "P2002"
        ) {
          continue;
        }
        throw err;
      }
    }
    return { count };
  }

  async update(args: {
    where: Row;
    data: Row;
    include?: Row;
    select?: Row;
  }): Promise<Row> {
    const flatWhere = this.flattenUniqueWhere(args.where);
    const target = this.store.tables[this.model].find((r) =>
      this.engine.matchesWhere(this.model, r, flatWhere)
    );
    if (!target) {
      const err = new Error(`Record to update not found in ${this.model}`);
      (err as unknown as { code: string }).code = "P2025";
      throw err;
    }
    const updated = this.engine.updateRow(this.model, target, args.data);
    return this.engine.projectRow(this.model, updated, args);
  }

  async updateMany(args: {
    where?: Row;
    data: Row;
  }): Promise<{ count: number }> {
    const matches = this.store.tables[this.model].filter((r) =>
      args.where ? this.engine.matchesWhere(this.model, r, args.where) : true
    );
    for (const r of matches) {
      this.engine.updateRow(this.model, r, args.data);
    }
    return { count: matches.length };
  }

  async upsert(args: {
    where: Row;
    create: Row;
    update: Row;
    include?: Row;
    select?: Row;
  }): Promise<Row> {
    const flatWhere = this.flattenUniqueWhere(args.where);
    const existing = this.store.tables[this.model].find((r) =>
      this.engine.matchesWhere(this.model, r, flatWhere)
    );
    if (existing) {
      const updated = this.engine.updateRow(this.model, existing, args.update);
      return this.engine.projectRow(this.model, updated, args);
    }
    const created = this.engine.insertRow(this.model, args.create);
    return this.engine.projectRow(this.model, created, args);
  }

  async delete(args: {
    where: Row;
    include?: Row;
    select?: Row;
  }): Promise<Row> {
    const flatWhere = this.flattenUniqueWhere(args.where);
    const target = this.store.tables[this.model].find((r) =>
      this.engine.matchesWhere(this.model, r, flatWhere)
    );
    if (!target) {
      const err = new Error(`Record to delete not found in ${this.model}`);
      (err as unknown as { code: string }).code = "P2025";
      throw err;
    }
    const snapshot = this.engine.projectRow(this.model, target, args);
    this.engine.deleteRow(this.model, String(target.id));
    return snapshot;
  }

  async deleteMany(args?: { where?: Row }): Promise<{ count: number }> {
    const matches = this.store.tables[this.model].filter((r) =>
      args?.where ? this.engine.matchesWhere(this.model, r, args.where) : true
    );
    const ids = matches.map((m) => String(m.id));
    for (const id of ids) {
      this.engine.deleteRow(this.model, id);
    }
    return { count: ids.length };
  }

  async count(args?: { where?: Row }): Promise<number> {
    return this.store.tables[this.model].filter((r) =>
      args?.where ? this.engine.matchesWhere(this.model, r, args.where) : true
    ).length;
  }

  private computeAggregates(
    rows: Row[],
    args: {
      _max?: Record<string, boolean>;
      _min?: Record<string, boolean>;
      _count?: boolean | Record<string, boolean>;
      _sum?: Record<string, boolean>;
      _avg?: Record<string, boolean>;
    }
  ): Row {
    const result: Row = {};
    if (args._count) {
      if (args._count === true) {
        result._count = rows.length;
      } else {
        const counts: Row = {};
        for (const field of Object.keys(args._count)) {
          counts[field] =
            field === "_all"
              ? rows.length
              : rows.filter((r) => r[field] !== null && r[field] !== undefined).length;
        }
        result._count = counts;
      }
    }
    if (args._max) {
      const maxObj: Row = {};
      for (const field of Object.keys(args._max)) {
        let best: unknown = null;
        for (const r of rows) {
          const val = r[field];
          if (val === null || val === undefined) continue;
          if (best === null || compareValues(val, best) > 0) best = val;
        }
        maxObj[field] = cloneValue(best);
      }
      result._max = maxObj;
    }
    if (args._min) {
      const minObj: Row = {};
      for (const field of Object.keys(args._min)) {
        let best: unknown = null;
        for (const r of rows) {
          const val = r[field];
          if (val === null || val === undefined) continue;
          if (best === null || compareValues(val, best) < 0) best = val;
        }
        minObj[field] = cloneValue(best);
      }
      result._min = minObj;
    }
    if (args._sum) {
      const sumObj: Row = {};
      for (const field of Object.keys(args._sum)) {
        let total = 0;
        let hasAny = false;
        for (const r of rows) {
          if (typeof r[field] === "number") {
            total += r[field] as number;
            hasAny = true;
          }
        }
        sumObj[field] = hasAny ? total : null;
      }
      result._sum = sumObj;
    }
    if (args._avg) {
      const avgObj: Row = {};
      for (const field of Object.keys(args._avg)) {
        let total = 0;
        let cnt = 0;
        for (const r of rows) {
          if (typeof r[field] === "number") {
            total += r[field] as number;
            cnt++;
          }
        }
        avgObj[field] = cnt > 0 ? total / cnt : null;
      }
      result._avg = avgObj;
    }
    return result;
  }

  async aggregate(args: {
    where?: Row;
    _max?: Record<string, boolean>;
    _min?: Record<string, boolean>;
    _count?: boolean | Record<string, boolean>;
    _sum?: Record<string, boolean>;
    _avg?: Record<string, boolean>;
  }): Promise<Row> {
    const rows = this.store.tables[this.model].filter((r) =>
      args.where ? this.engine.matchesWhere(this.model, r, args.where) : true
    );
    return this.computeAggregates(rows, args);
  }

  async groupBy(args: {
    by: string | string[];
    where?: Row;
    orderBy?: Row | Row[];
    having?: Row;
    skip?: number;
    take?: number;
    _max?: Record<string, boolean>;
    _min?: Record<string, boolean>;
    _count?: boolean | Record<string, boolean>;
    _sum?: Record<string, boolean>;
    _avg?: Record<string, boolean>;
  }): Promise<Row[]> {
    if (args.having && Object.keys(args.having).length > 0) {
      throw new Error(`Unsupported groupBy.having on ${this.model} in InMemoryPrismaClient`);
    }
    const byFields = Array.isArray(args.by) ? args.by : [args.by];
    const rows = this.store.tables[this.model].filter((r) =>
      args.where ? this.engine.matchesWhere(this.model, r, args.where) : true
    );
    const groups = new Map<string, Row[]>();
    for (const r of rows) {
      const key = toDistinctKey(r, byFields);
      const bucket = groups.get(key);
      if (bucket) {
        bucket.push(r);
      } else {
        groups.set(key, [r]);
      }
    }
    let result: Row[] = [];
    for (const groupRows of groups.values()) {
      const entry: Row = {};
      for (const f of byFields) {
        entry[f] = cloneValue(groupRows[0]?.[f] ?? null);
      }
      Object.assign(entry, this.computeAggregates(groupRows, args));
      result.push(entry);
    }
    if (args.orderBy) {
      result = this.engine.sortRows(this.model, result, args.orderBy);
    }
    const start = args.skip ?? 0;
    const end = args.take !== undefined ? start + args.take : undefined;
    return result.slice(start, end);
  }

  private flattenUniqueWhere(where: Row): Row {
    const out: Row = {};
    for (const [k, v] of Object.entries(where)) {
      if (isPlainObject(v)) {
        const schema = SCHEMA[this.model];
        const isCompound = schema.uniques.some(
          (u) => Array.isArray(u) && u.join("_") === k
        );
        if (isCompound) {
          Object.assign(out, v);
          continue;
        }
      }
      out[k] = v;
    }
    return out;
  }
}

class InMemoryPrismaEngine {
  readonly delegates: Record<ModelName, InMemoryDelegate>;

  constructor(private readonly store: InMemoryPrismaStore) {
    const dels = {} as Record<ModelName, InMemoryDelegate>;
    for (const m of MODEL_NAMES) {
      dels[m] = new InMemoryDelegate(m, store, this);
    }
    this.delegates = dels;
  }

  insertRow(model: ModelName, data: Row): Row {
    const schema = SCHEMA[model];
    const now = this.store.nextNow();
    const row: Row = {
      id: typeof data.id === "string" && data.id ? data.id : this.store.nextId(model),
      ...schema.defaults(),
      createdAt: now,
      ...(schema.hasUpdatedAt ? { updatedAt: now } : {}),
    };

    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (k in schema.relations) {
        throw new Error(
          `Unsupported nested relation write on ${model}.${k} in InMemoryPrismaClient`
        );
      }
      row[k] = cloneValue(v);
    }

    this.assertForeignKeys(model, row);
    this.assertUniques(model, row);
    this.store.tables[model].push(row);
    return row;
  }

  updateRow(model: ModelName, target: Row, data: Row): Row {
    const schema = SCHEMA[model];
    const candidate = cloneValue(target);
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (k in schema.relations) {
        throw new Error(
          `Unsupported nested relation write on ${model}.${k} in InMemoryPrismaClient`
        );
      }
      if (isPlainObject(v) && typeof v.increment === "number") {
        candidate[k] = (Number(candidate[k] ?? 0) || 0) + v.increment;
      } else if (isPlainObject(v) && typeof v.decrement === "number") {
        candidate[k] = (Number(candidate[k] ?? 0) || 0) - v.decrement;
      } else if (isPlainObject(v) && "set" in v) {
        candidate[k] = cloneValue(v.set);
      } else {
        candidate[k] = cloneValue(v);
      }
    }
    if (schema.hasUpdatedAt && data.updatedAt === undefined) {
      candidate.updatedAt = this.store.nextNow();
    }

    this.assertForeignKeys(model, candidate);
    this.assertUniques(model, candidate, String(target.id));
    Object.assign(target, candidate);
    return target;
  }

  deleteRow(model: ModelName, id: string): void {
    const schema = SCHEMA[model];
    const idx = this.store.tables[model].findIndex((r) => r.id === id);
    if (idx < 0) return;
    const [removed] = this.store.tables[model].splice(idx, 1);
    if (!removed) return;

    for (const rel of Object.values(schema.relations)) {
      if (!rel.onDelete || rel.onDelete === "NoAction") continue;
      const keyVal = removed[rel.localField];
      if (keyVal === null || keyVal === undefined) continue;

      if (rel.onDelete === "Cascade") {
        const childIds = this.store.tables[rel.targetModel]
          .filter((child) => valuesEqual(child[rel.foreignField], keyVal))
          .map((child) => String(child.id));
        for (const cid of childIds) {
          this.deleteRow(rel.targetModel, cid);
        }
      } else if (rel.onDelete === "SetNull") {
        for (const child of this.store.tables[rel.targetModel]) {
          if (valuesEqual(child[rel.foreignField], keyVal)) {
            child[rel.foreignField] = null;
          }
        }
      }
    }
  }

  private assertForeignKeys(model: ModelName, row: Row): void {
    const schema = SCHEMA[model];
    for (const rel of Object.values(schema.relations)) {
      if (rel.type !== "one" || rel.isInverse) continue;
      const fkVal = row[rel.localField];
      if (fkVal === null || fkVal === undefined) continue;
      const parentExists = this.store.tables[rel.targetModel].some((parent) =>
        valuesEqual(parent[rel.foreignField], fkVal)
      );
      if (!parentExists) {
        const err = new Error(
          `Foreign key constraint failed on ${model}.${rel.localField} -> ${rel.targetModel}.${rel.foreignField}`
        );
        (err as unknown as { code: string }).code = "P2003";
        throw err;
      }
    }
  }

  private assertUniques(model: ModelName, row: Row, ignoreId?: string): void {
    const schema = SCHEMA[model];
    for (const u of schema.uniques) {
      const fields = Array.isArray(u) ? u : [u];
      const values = fields.map((f) => row[f]);
      if (values.some((v) => v === null || v === undefined)) continue;

      const conflict = this.store.tables[model].find((existing) => {
        if (ignoreId && existing.id === ignoreId) return false;
        return fields.every((f, idx) => valuesEqual(existing[f], values[idx]));
      });
      if (conflict) {
        const err = new Error(
          `Unique constraint failed on ${model} (${fields.join(",")})`
        );
        (err as unknown as { code: string }).code = "P2002";
        throw err;
      }
    }
  }

  matchesWhere(model: ModelName, row: Row, where: Row): boolean {
    const schema = SCHEMA[model];
    for (const [key, cond] of Object.entries(where)) {
      if (cond === undefined) continue;
      if (key === "AND") {
        const list = Array.isArray(cond) ? cond : [cond];
        if (!list.every((sub) => this.matchesWhere(model, row, sub as Row))) {
          return false;
        }
        continue;
      }
      if (key === "OR") {
        const list = Array.isArray(cond) ? cond : [cond];
        if (!list.some((sub) => this.matchesWhere(model, row, sub as Row))) {
          return false;
        }
        continue;
      }
      if (key === "NOT") {
        const list = Array.isArray(cond) ? cond : [cond];
        if (list.some((sub) => this.matchesWhere(model, row, sub as Row))) {
          return false;
        }
        continue;
      }

      const rel = schema.relations[key];
      if (rel) {
        if (!this.matchesRelation(row, rel, cond)) return false;
        continue;
      }

      if (!this.matchesField(row[key], cond)) return false;
    }
    return true;
  }

  private matchesRelation(row: Row, rel: RelationDef, cond: unknown): boolean {
    const localVal = row[rel.localField];
    if (rel.type === "many") {
      const children =
        localVal === null || localVal === undefined
          ? []
          : this.store.tables[rel.targetModel].filter((c) =>
              valuesEqual(c[rel.foreignField], localVal)
            );
      if (!isPlainObject(cond)) return true;
      if ("some" in cond) {
        const sub = (cond.some ?? {}) as Row;
        return children.some((c) =>
          this.matchesWhere(rel.targetModel, c, sub)
        );
      }
      if ("every" in cond) {
        const sub = (cond.every ?? {}) as Row;
        return children.every((c) =>
          this.matchesWhere(rel.targetModel, c, sub)
        );
      }
      if ("none" in cond) {
        const sub = (cond.none ?? {}) as Row;
        return !children.some((c) =>
          this.matchesWhere(rel.targetModel, c, sub)
        );
      }
      return true;
    }

    // type === "one"
    const target =
      localVal === null || localVal === undefined
        ? null
        : this.store.tables[rel.targetModel].find((c) =>
            valuesEqual(c[rel.foreignField], localVal)
          ) ?? null;

    if (cond === null) return target === null;
    if (!isPlainObject(cond)) return true;
    if ("is" in cond) {
      if (cond.is === null) return target === null;
      return target
        ? this.matchesWhere(rel.targetModel, target, cond.is as Row)
        : false;
    }
    if ("isNot" in cond) {
      if (cond.isNot === null) return target !== null;
      return target
        ? !this.matchesWhere(rel.targetModel, target, cond.isNot as Row)
        : true;
    }
    // Shorthand relation filter: { project: { isArchived: false } }
    return target ? this.matchesWhere(rel.targetModel, target, cond) : false;
  }

  private matchesField(value: unknown, cond: unknown): boolean {
    if (cond === null) return value === null || value === undefined;
    if (!isPlainObject(cond)) {
      return valuesEqual(value, cond);
    }

    const opKeys = [
      "equals",
      "not",
      "in",
      "notIn",
      "lt",
      "lte",
      "gt",
      "gte",
      "contains",
      "startsWith",
      "endsWith",
      "mode",
    ];
    const hasFilterOp = Object.keys(cond).some((k) => opKeys.includes(k));
    if (!hasFilterOp) {
      if (Object.keys(cond).length === 0) return true;
      throw new Error(
        `Unsupported where filter operator(s) [${Object.keys(cond).join(", ")}] in InMemoryPrismaClient`
      );
    }

    const insensitive = cond.mode === "insensitive";
    const normStr = (v: unknown) =>
      insensitive ? String(v).toLowerCase() : String(v);

    if ("equals" in cond) {
      if (cond.equals === null) {
        if (value !== null && value !== undefined) return false;
      } else if (!valuesEqual(value, cond.equals, insensitive)) {
        return false;
      }
    }
    if ("not" in cond) {
      if (cond.not === null) {
        if (value === null || value === undefined) return false;
      } else if (isPlainObject(cond.not)) {
        if (this.matchesField(value, cond.not)) return false;
      } else if (valuesEqual(value, cond.not, insensitive)) {
        return false;
      }
    }
    if ("in" in cond && Array.isArray(cond.in)) {
      const list = cond.in as unknown[];
      if (!list.some((item) => valuesEqual(value, item, insensitive))) {
        return false;
      }
    }
    if ("notIn" in cond && Array.isArray(cond.notIn)) {
      const list = cond.notIn as unknown[];
      if (list.some((item) => valuesEqual(value, item, insensitive))) {
        return false;
      }
    }
    if ("lt" in cond) {
      if (
        value === null ||
        value === undefined ||
        compareValues(value, cond.lt) >= 0
      ) {
        return false;
      }
    }
    if ("lte" in cond) {
      if (
        value === null ||
        value === undefined ||
        compareValues(value, cond.lte) > 0
      ) {
        return false;
      }
    }
    if ("gt" in cond) {
      if (
        value === null ||
        value === undefined ||
        compareValues(value, cond.gt) <= 0
      ) {
        return false;
      }
    }
    if ("gte" in cond) {
      if (
        value === null ||
        value === undefined ||
        compareValues(value, cond.gte) < 0
      ) {
        return false;
      }
    }
    if ("contains" in cond) {
      if (typeof value !== "string") return false;
      if (!normStr(value).includes(normStr(cond.contains))) return false;
    }
    if ("startsWith" in cond) {
      if (typeof value !== "string") return false;
      if (!normStr(value).startsWith(normStr(cond.startsWith))) return false;
    }
    if ("endsWith" in cond) {
      if (typeof value !== "string") return false;
      if (!normStr(value).endsWith(normStr(cond.endsWith))) return false;
    }
    return true;
  }

  private compareByOrderSpec(
    model: ModelName,
    a: Row,
    b: Row,
    spec: Row
  ): number {
    const schema = SCHEMA[model];
    for (const [field, dir] of Object.entries(spec)) {
      if (dir === undefined) continue;
      if (dir === "asc" || dir === "desc") {
        const cmp = compareValues(a[field], b[field]);
        if (cmp !== 0) return dir === "desc" ? -cmp : cmp;
        continue;
      }
      if (isPlainObject(dir)) {
        const rel = schema.relations[field];
        if (rel && rel.type === "one") {
          const resolveParent = (row: Row): Row | null => {
            const fk = row[rel.localField];
            if (fk === null || fk === undefined) return null;
            return (
              this.store.tables[rel.targetModel].find((p) =>
                valuesEqual(p[rel.foreignField], fk)
              ) ?? null
            );
          };
          const pa = resolveParent(a);
          const pb = resolveParent(b);
          if (!pa && !pb) continue;
          if (!pa) return 1;
          if (!pb) return -1;
          const cmp = this.compareByOrderSpec(rel.targetModel, pa, pb, dir);
          if (cmp !== 0) return cmp;
          continue;
        }
        throw new Error(
          `Unsupported nested orderBy on ${model}.${field} in InMemoryPrismaClient`
        );
      }
      throw new Error(
        `Unsupported orderBy direction for ${model}.${field} in InMemoryPrismaClient`
      );
    }
    return 0;
  }

  private validateOrderSpec(model: ModelName, spec: Row): void {
    const schema = SCHEMA[model];
    for (const [field, dir] of Object.entries(spec)) {
      if (dir === undefined) continue;
      if (dir === "asc" || dir === "desc") continue;
      if (isPlainObject(dir)) {
        const rel = schema.relations[field];
        if (rel && rel.type === "one") {
          this.validateOrderSpec(rel.targetModel, dir);
          continue;
        }
        throw new Error(
          `Unsupported nested orderBy on ${model}.${field} in InMemoryPrismaClient`
        );
      }
      throw new Error(
        `Unsupported orderBy direction for ${model}.${field} in InMemoryPrismaClient`
      );
    }
  }

  sortRows(model: ModelName, rows: Row[], orderBy: Row | Row[]): Row[] {
    const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
    for (const spec of specs) {
      this.validateOrderSpec(model, spec);
    }
    return [...rows].sort((a, b) => {
      for (const spec of specs) {
        const cmp = this.compareByOrderSpec(model, a, b, spec);
        if (cmp !== 0) return cmp;
      }
      return 0;
    });
  }

  projectRow(
    model: ModelName,
    row: Row,
    args?: { select?: Row; include?: Row }
  ): Row {
    const schema = SCHEMA[model];
    if (args?.select) {
      const out: Row = {};
      for (const [key, spec] of Object.entries(args.select)) {
        if (!spec) continue;
        if (key === "_count" && isPlainObject(spec)) {
          out._count = this.computeCounts(model, row, spec);
        } else if (key in schema.relations) {
          out[key] = this.resolveRelationProjection(
            row,
            schema.relations[key],
            spec
          );
        } else {
          out[key] = cloneValue(row[key]);
        }
      }
      return out;
    }

    const base = cloneValue(row);
    if (args?.include) {
      for (const [key, spec] of Object.entries(args.include)) {
        if (!spec) continue;
        if (key === "_count" && isPlainObject(spec)) {
          base._count = this.computeCounts(model, row, spec);
        } else if (key in schema.relations) {
          base[key] = this.resolveRelationProjection(
            row,
            schema.relations[key],
            spec
          );
        }
      }
    }
    return base;
  }

  private computeCounts(model: ModelName, row: Row, spec: Row): Row {
    const schema = SCHEMA[model];
    const selectMap = isPlainObject(spec.select) ? spec.select : spec;
    const out: Row = {};
    for (const [relName, relCond] of Object.entries(selectMap)) {
      if (!relCond) continue;
      const rel = schema.relations[relName];
      if (!rel) continue;
      const localVal = row[rel.localField];
      if (localVal === null || localVal === undefined) {
        out[relName] = 0;
        continue;
      }
      const children = this.store.tables[rel.targetModel].filter((c) =>
        valuesEqual(c[rel.foreignField], localVal)
      );
      if (isPlainObject(relCond) && isPlainObject(relCond.where)) {
        out[relName] = children.filter((c) =>
          this.matchesWhere(rel.targetModel, c, relCond.where as Row)
        ).length;
      } else {
        out[relName] = children.length;
      }
    }
    return out;
  }

  private resolveRelationProjection(
    row: Row,
    rel: RelationDef,
    spec: unknown
  ): unknown {
    const localVal = row[rel.localField];
    if (localVal === null || localVal === undefined) {
      return rel.type === "many" ? [] : null;
    }
    const nestedArgs = isPlainObject(spec) ? spec : undefined;
    if (rel.type === "one") {
      const target = this.store.tables[rel.targetModel].find((c) =>
        valuesEqual(c[rel.foreignField], localVal)
      );
      return target
        ? this.projectRow(rel.targetModel, target, nestedArgs)
        : null;
    }
    let children = this.store.tables[rel.targetModel].filter((c) =>
      valuesEqual(c[rel.foreignField], localVal)
    );
    if (nestedArgs?.where && isPlainObject(nestedArgs.where)) {
      children = children.filter((c) =>
        this.matchesWhere(rel.targetModel, c, nestedArgs.where as Row)
      );
    }
    if (nestedArgs?.orderBy) {
      children = this.sortRows(
        rel.targetModel,
        children,
        nestedArgs.orderBy as Row | Row[]
      );
    }
    const skip = typeof nestedArgs?.skip === "number" ? nestedArgs.skip : 0;
    const take =
      typeof nestedArgs?.take === "number" ? nestedArgs.take : undefined;
    const sliced = children.slice(
      skip,
      take !== undefined ? skip + take : undefined
    );
    return sliced.map((c) =>
      this.projectRow(rel.targetModel, c, nestedArgs)
    );
  }
}

export type InMemoryPrismaClient = PrismaClient & {
  __store: InMemoryPrismaStore;
  __reset: () => void;
};

export function createInMemoryPrisma(): InMemoryPrismaClient {
  const store = new InMemoryPrismaStore();
  const engine = new InMemoryPrismaEngine(store);

  let txQueue: Promise<void> = Promise.resolve();
  const txAsyncScope = new AsyncLocalStorage<boolean>();

  const withTxLock = async <T>(fn: () => Promise<T>): Promise<T> => {
    let release!: () => void;
    const prev = txQueue;
    txQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  };

  const runInSnapshot = async <T>(
    arg: ((tx: PrismaClient) => Promise<T>) | Promise<unknown>[]
  ): Promise<T> => {
    const snap = store.snapshot();
    try {
      if (typeof arg === "function") {
        return await arg(client as unknown as PrismaClient);
      }
      if (Array.isArray(arg)) {
        return (await Promise.all(arg)) as unknown as T;
      }
      throw new Error("Unsupported $transaction argument");
    } catch (err) {
      store.restore(snap);
      throw err;
    }
  };

  const client: Record<string, unknown> = {
    __store: store,
    __reset: () => store.reset(),
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    $transaction: async (
      arg: ((tx: PrismaClient) => Promise<unknown>) | Promise<unknown>[]
    ) => {
      if (txAsyncScope.getStore()) {
        return runInSnapshot(arg);
      }
      return withTxLock(() =>
        txAsyncScope.run(true, () => runInSnapshot(arg))
      );
    },
  };

  for (const model of MODEL_NAMES) {
    client[model] = engine.delegates[model];
  }

  return client as unknown as InMemoryPrismaClient;
}
