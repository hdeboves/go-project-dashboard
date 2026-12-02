import { NextRequest } from "next/server";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  USER_SESSION_COOKIE,
  encodeSessionToken,
} from "@/lib/auth/session";
import { encryptSecret } from "@/lib/crypto";
import { provisionProjectTree } from "@/lib/drive/tree-service";
import { DocsAdapter } from "@/lib/google/docs";
import { GoogleWorkspaceGateway } from "@/lib/google/gateway";
import {
  APRES_VENTE_FOLDER_ID,
  PROD_IMMUTABLE_IDS,
  PROD_ROOT_FOLDER_ID,
  SHARED_DRIVE_ID,
  SandboxViolationError,
  clearSandboxCacheForTests,
} from "@/lib/google/sandbox-guard";
import { prisma } from "@/lib/prisma";
import { createInMemoryGoogleDouble } from "../doubles/in-memory-google";

const testCookies = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      testCookies.has(name)
        ? { name, value: testCookies.get(name)! }
        : undefined,
  }),
}));

import { GET as docsGet, POST as docsPost } from "@/app/api/projects/[id]/docs/route";
import {
  GET as driveFilesGet,
  POST as driveFilesPost,
} from "@/app/api/projects/[id]/drive/files/route";
import { GET as workspaceSummaryGet } from "@/app/api/projects/[id]/workspace-summary/route";
import { GET as projectsGet, POST as projectsPost } from "@/app/api/projects/route";
import { GET as shellStatusGet } from "@/app/api/shell/status/route";

describe("M2 Backend: DocsAdapter, Gateway, Auth/OAuth Isolation & Unified Workspace APIs", () => {
  const origRequireAuth = process.env.REQUIRE_AUTH;
  const origHarness = process.env.TEST_BOUNDARY_HARNESS;
  const origClientId = process.env.GOOGLE_CLIENT_ID;
  const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;

  const createdProjectIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdConnectionEmails: string[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    testCookies.clear();
    clearSandboxCacheForTests();
    globalThis.__GO_TEST_BOUNDARY__ = undefined;

    if (origRequireAuth !== undefined) process.env.REQUIRE_AUTH = origRequireAuth;
    else delete process.env.REQUIRE_AUTH;

    if (origHarness !== undefined) process.env.TEST_BOUNDARY_HARNESS = origHarness;
    else delete process.env.TEST_BOUNDARY_HARNESS;

    if (origClientId !== undefined) process.env.GOOGLE_CLIENT_ID = origClientId;
    else delete process.env.GOOGLE_CLIENT_ID;

    if (origClientSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
    else delete process.env.GOOGLE_CLIENT_SECRET;
  });

  afterAll(async () => {
    if (createdProjectIds.length > 0) {
      await prisma.project.deleteMany({
        where: { id: { in: createdProjectIds } },
      });
    }
    if (createdConnectionEmails.length > 0) {
      await prisma.googleConnection.deleteMany({
        where: { userEmail: { in: createdConnectionEmails } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
  });

  async function seedSandboxProject(params: {
    codeProjet: string;
    client: string;
    nomJeu: string;
    ownerId?: string | null;
    calendarId?: string | null;
    gateway?: ReturnType<typeof createInMemoryGoogleDouble>;
  }) {
    const gw = params.gateway ?? createInMemoryGoogleDouble();
    const project = await prisma.project.create({
      data: {
        codeProjet: params.codeProjet,
        client: params.client,
        nomJeu: params.nomJeu,
        isSandbox: true,
        ownerId: params.ownerId ?? null,
        calendarId: params.calendarId ?? null,
      },
    });
    createdProjectIds.push(project.id);
    await provisionProjectTree(prisma, gw.drive, project.id);
    const refreshed = await prisma.project.findUniqueOrThrow({
      where: { id: project.id },
    });
    return { project: refreshed, gw };
  }

  // 1. DocsAdapter & SandboxGuard
  describe("1. DocsAdapter & SandboxGuard", () => {
    it("creates a Google Doc inside a valid sandbox folder and blocks PROD/container/non-sandbox parents", async () => {
      const gw = createInMemoryGoogleDouble(["sbx_root_docs"]);
      gw.drive.files.set("sbx_root_docs", {
        id: "sbx_root_docs",
        name: "[PILOTE - 326901] Client - Game",
        mimeType: "application/vnd.google-apps.folder",
        parents: [APRES_VENTE_FOLDER_ID],
      });
      gw.drive.files.set("sbx_folder_0023", {
        id: "sbx_folder_0023",
        name: "02.3 Comptes Rendus",
        mimeType: "application/vnd.google-apps.folder",
        parents: ["sbx_root_docs"],
      });

      const adapter = new DocsAdapter({
        auth: {} as never,
        drive: gw.drive,
        resolver: gw.drive,
        sandboxCtx: { allowedRootIds: ["sbx_root_docs"] },
      });

      const created = await adapter.createDocument({
        title: "CR Kickoff Sandbox",
        parentId: "sbx_folder_0023",
        paragraphs: ["Premier paragraphe", "Deuxième paragraphe"],
      });

      expect(created.documentId).toBeTruthy();
      expect(created.title).toBe("CR Kickoff Sandbox");
      expect(created.webViewLink).toContain(created.documentId);
      expect(gw.drive.createCalls).toHaveLength(1);
      expect(gw.drive.createCalls[0]).toMatchObject({
        parentId: "sbx_folder_0023",
        name: "CR Kickoff Sandbox",
        mimeType: "application/vnd.google-apps.document",
      });

      // Reject PROD immutable folder
      await expect(
        adapter.createDocument({
          title: "Illegal PROD Doc",
          parentId: PROD_ROOT_FOLDER_ID,
        })
      ).rejects.toThrow(SandboxViolationError);

      // Reject protected container ID (Shared Drive root)
      await expect(
        adapter.createDocument({
          title: "Illegal Container Doc",
          parentId: SHARED_DRIVE_ID,
        })
      ).rejects.toThrow(SandboxViolationError);

      // Reject non-sandbox folder
      gw.drive.files.set("foreign_folder_xyz", {
        id: "foreign_folder_xyz",
        name: "Unrelated Folder",
        mimeType: "application/vnd.google-apps.folder",
        parents: [],
      });
      await expect(
        adapter.createDocument({
          title: "Illegal Non-Sandbox Doc",
          parentId: "foreign_folder_xyz",
        })
      ).rejects.toThrow(SandboxViolationError);
    });

    it("enforces SandboxGuard BEFORE empty-check in appendParagraphs and appends via batchUpdate", async () => {
      const gw = createInMemoryGoogleDouble(["sbx_root_append"]);
      gw.drive.files.set("sbx_root_append", {
        id: "sbx_root_append",
        name: "[PILOTE - 326902] Client - Game",
        mimeType: "application/vnd.google-apps.folder",
        parents: [APRES_VENTE_FOLDER_ID],
      });
      gw.drive.files.set("sbx_doc_1", {
        id: "sbx_doc_1",
        name: "Doc Sandbox",
        mimeType: "application/vnd.google-apps.document",
        parents: ["sbx_root_append"],
      });

      const adapter = new DocsAdapter({
        auth: {} as never,
        drive: gw.drive,
        resolver: gw.drive,
        sandboxCtx: { allowedRootIds: ["sbx_root_append"] },
      });

      const prodId = Array.from(PROD_IMMUTABLE_IDS)[1];
      // Even with empty paragraphs, PROD target MUST throw SandboxViolationError
      await expect(
        adapter.appendParagraphs({ documentId: prodId, paragraphs: [] })
      ).rejects.toThrow(SandboxViolationError);

      const batchSpy = vi
        .spyOn(
          (
            adapter as unknown as {
              api: {
                documents: {
                  batchUpdate: (...args: unknown[]) => Promise<unknown>;
                };
              };
            }
          ).api.documents,
          "batchUpdate"
        )
        .mockResolvedValue({ data: {} });

      const emptyRes = await adapter.appendParagraphs({
        documentId: "sbx_doc_1",
        paragraphs: ["   ", ""],
      });
      expect(emptyRes).toEqual({ documentId: "sbx_doc_1", appendedCount: 0 });
      expect(batchSpy).not.toHaveBeenCalled();

      const res = await adapter.appendParagraphs({
        documentId: "sbx_doc_1",
        paragraphs: ["Point 1", "Point 2"],
      });
      expect(res).toEqual({ documentId: "sbx_doc_1", appendedCount: 2 });
      expect(batchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: "sbx_doc_1",
          requestBody: {
            requests: [
              {
                insertText: {
                  endOfSegmentLocation: { segmentId: "" },
                  text: "\nPoint 1\n\nPoint 2\n",
                },
              },
            ],
          },
        })
      );
    });

    it("extracts title, paragraphs, previewText and wordCount in getDocumentSummary (including tabs fallback)", async () => {
      const gw = createInMemoryGoogleDouble();
      const adapter = new DocsAdapter({
        auth: {} as never,
        drive: gw.drive,
        resolver: gw.drive,
        sandboxCtx: { allowedRootIds: [] },
      });

      const getSpy = vi
        .spyOn(
          (
            adapter as unknown as {
              api: {
                documents: {
                  get: (...args: unknown[]) => Promise<unknown>;
                };
              };
            }
          ).api.documents,
          "get"
        )
        .mockResolvedValueOnce({
          data: {
            documentId: "doc_body_1",
            title: "Compte Rendu Kickoff",
            revisionId: "rev_42",
            body: {
              content: [
                {
                  paragraph: {
                    elements: [{ textRun: { content: "Bonjour équipe\n" } }],
                  },
                },
                {
                  table: {
                    tableRows: [
                      {
                        tableCells: [
                          {
                            content: [
                              {
                                paragraph: {
                                  elements: [
                                    { textRun: { content: "Action A" } },
                                  ],
                                },
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                },
              ],
            },
          },
        })
        .mockResolvedValueOnce({
          data: {
            documentId: "doc_tabs_2",
            title: "Doc Multi Tabs",
            revisionId: null,
            tabs: [
              {
                documentTab: {
                  body: {
                    content: [
                      {
                        paragraph: {
                          elements: [
                            { textRun: { content: "Contenu onglet principal" } },
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            ],
          },
        });

      const bodySummary = await adapter.getDocumentSummary("doc_body_1");
      expect(bodySummary).toEqual({
        documentId: "doc_body_1",
        title: "Compte Rendu Kickoff",
        revisionId: "rev_42",
        paragraphs: ["Bonjour équipe", "Action A"],
        previewText: "Bonjour équipe\n\nAction A",
        wordCount: 4,
        webViewLink: "https://docs.google.com/document/d/doc_body_1/edit",
      });

      const tabsSummary = await adapter.getDocumentSummary("doc_tabs_2");
      expect(tabsSummary).toEqual({
        documentId: "doc_tabs_2",
        title: "Doc Multi Tabs",
        revisionId: null,
        paragraphs: ["Contenu onglet principal"],
        previewText: "Contenu onglet principal",
        wordCount: 3,
        webViewLink: "https://docs.google.com/document/d/doc_tabs_2/edit",
      });
      expect(getSpy).toHaveBeenCalledTimes(2);
    });
  });

  // 2. GoogleWorkspaceGateway & InMemoryGoogleDouble
  describe("2. GoogleWorkspaceGateway & InMemoryGoogleDouble wiring", () => {
    it("exposes DocsAdapter on GoogleWorkspaceGateway and InMemoryDocsDouble on createInMemoryGoogleDouble()", async () => {
      const gateway = new GoogleWorkspaceGateway({
        auth: {} as never,
        sandboxCtx: { allowedRootIds: [] },
        registeredCalendarIds: [],
      });
      expect(gateway.docs).toBeInstanceOf(DocsAdapter);

      const double = createInMemoryGoogleDouble(["sbx_gw_root"]);
      double.drive.files.set("sbx_gw_root", {
        id: "sbx_gw_root",
        name: "[PILOTE - 326903] Test",
        mimeType: "application/vnd.google-apps.folder",
        parents: [APRES_VENTE_FOLDER_ID],
      });

      const created = await double.docs.createDocument({
        title: "Note Double",
        parentId: "sbx_gw_root",
        paragraphs: ["Ligne 1"],
      });
      expect(double.drive.files.has(created.documentId)).toBe(true);

      await double.docs.appendParagraphs({
        documentId: created.documentId,
        paragraphs: ["Ligne 2 ajoutée"],
      });

      const summary = await double.docs.getDocumentSummary(created.documentId);
      expect(summary.title).toBe("Note Double");
      expect(summary.paragraphs).toEqual(["Ligne 1", "Ligne 2 ajoutée"]);
      expect(summary.wordCount).toBe(5);
    });
  });

  // 3. POST /api/projects Auth Gate
  describe("3. POST /api/projects strict auth gate", () => {
    it("returns 401 UNAUTHORIZED (not 400 VALIDATION_ERROR) when REQUIRE_AUTH=1 and session cookie is absent", async () => {
      process.env.REQUIRE_AUTH = "1";
      testCookies.clear();

      const req = new NextRequest("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const res = await projectsPost(req);
      expect(res.status).toBe(401);
      const data = (await res.json()) as { code?: string };
      expect(data.code).toBe("UNAUTHORIZED");
    });
  });

  // 4. GET /api/shell/status Per-User Google Isolation
  describe("4. GET /api/shell/status per-user Google connection isolation", () => {
    it("isolates GoogleConnection per signed-in user and never leaks another user's email or tokens", async () => {
      process.env.REQUIRE_AUTH = "1";
      process.env.GOOGLE_CLIENT_ID = "test-client-id";
      process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";

      const suffix = Date.now();
      const userA = await prisma.user.create({
        data: {
          email: `user-a-${suffix}@gamersorigin.com`,
          name: "User A",
          role: "MEMBER",
        },
      });
      const userB = await prisma.user.create({
        data: {
          email: `user-b-${suffix}@gamersorigin.com`,
          name: "User B",
          role: "MEMBER",
        },
      });
      createdUserIds.push(userA.id, userB.id);

      await prisma.googleConnection.create({
        data: {
          userId: userB.id,
          userEmail: userB.email,
          accessTokenEnc: encryptSecret("secret-access-token"),
          refreshTokenEnc: encryptSecret("secret-refresh-token"),
          expiresAt: new Date(Date.now() + 3600_000),
          scope: "https://www.googleapis.com/auth/drive",
        },
      });
      createdConnectionEmails.push(userB.email);

      // Sign in as User A (no GoogleConnection of their own)
      testCookies.set(USER_SESSION_COOKIE, encodeSessionToken(userA.id));
      const resA = await shellStatusGet();
      expect(resA.status).toBe(200);
      const rawA = await resA.text();
      const jsonA = JSON.parse(rawA) as Record<string, unknown>;
      expect(jsonA.googleConnected).toBe(false);
      expect(jsonA.googleEmail).toBeNull();
      expect(rawA).not.toContain(userB.email);
      expect(rawA).not.toContain("accessTokenEnc");
      expect(rawA).not.toContain("refreshTokenEnc");

      // Sign in as User B (has GoogleConnection)
      testCookies.set(USER_SESSION_COOKIE, encodeSessionToken(userB.id));
      const resB = await shellStatusGet();
      expect(resB.status).toBe(200);
      const rawB = await resB.text();
      const jsonB = JSON.parse(rawB) as Record<string, unknown>;
      expect(jsonB.googleConnected).toBe(true);
      expect(jsonB.googleEmail).toBe(userB.email);
      expect(rawB).not.toContain("accessTokenEnc");
      expect(rawB).not.toContain("refreshTokenEnc");
    });

    it("never leaks googleEmail to unauthenticated callers when REQUIRE_AUTH=1 even if OAuth client credentials are unset", async () => {
      process.env.REQUIRE_AUTH = "1";
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
      testCookies.clear();

      const suffix = Date.now();
      const user = await prisma.user.create({
        data: {
          email: `strict-no-oauth-${suffix}@gamersorigin.com`,
          name: "Strict User",
          role: "MEMBER",
        },
      });
      createdUserIds.push(user.id);

      await prisma.googleConnection.create({
        data: {
          userId: user.id,
          userEmail: user.email,
          accessTokenEnc: encryptSecret("token-1"),
          refreshTokenEnc: encryptSecret("refresh-1"),
          expiresAt: new Date(Date.now() + 3600_000),
          scope: "https://www.googleapis.com/auth/drive",
        },
      });
      createdConnectionEmails.push(user.email);

      const res = await shellStatusGet();
      expect(res.status).toBe(200);
      const raw = await res.text();
      const json = JSON.parse(raw) as Record<string, unknown>;
      expect(json.currentUser).toBeNull();
      expect(json.oauthConfigured).toBe(false);
      expect(json.googleConnected).toBe(false);
      expect(json.googleEmail).toBeNull();
      expect(raw).not.toContain(user.email);
    });
  });

  // 5. GET /api/projects/[id]/workspace-summary
  describe("5. GET /api/projects/[id]/workspace-summary", () => {
    it("returns Drive nodes, Gmail Draft-First summary, Calendar live events (max 5, secondary only), and R4 compliance, degrading gracefully when Google is disconnected", async () => {
      const { project, gw } = await seedSandboxProject({
        codeProjet: "326910",
        client: "Workspace Summary Co",
        nomJeu: "Fortnite",
        calendarId: "c_secondary_project_326910@group.calendar.google.com",
      });

      const weekly = await prisma.weeklyReport.create({
        data: {
          projectId: project.id,
          weekStart: new Date("2026-12-01T00:00:00Z"),
          weekEnd: new Date("2026-12-07T00:00:00Z"),
          title: "Weekly #1",
          gmailDraftId: "draft_weekly_1",
          status: "DRAFT_READY",
        },
      });
      await prisma.invoice.create({
        data: {
          projectId: project.id,
          originalFilename: "facture.pdf",
          pennylaneDraftId: "draft_pennylane_1",
          gmailMessageId: "gmail_msg_1",
          status: "PENDING_VALIDATION",
          amountHt: 500,
        },
      });
      await prisma.calendarEvent.create({
        data: {
          projectId: project.id,
          title: "Local Fallback Event",
          startAt: new Date(Date.now() + 86_400_000),
          endAt: new Date(Date.now() + 90_000_000),
          status: "SCHEDULED",
        },
      });

      // Connected Google mock with 7 upcoming events -> must return max 5
      process.env.TEST_BOUNDARY_HARNESS = "1";
      const listEventsSpy = vi
        .spyOn(gw.calendar, "listEvents")
        .mockResolvedValue(
          Array.from({ length: 7 }, (_, i) => ({
            id: `g_evt_${i + 1}`,
            summary: `Point Client #${i + 1}`,
            start: { dateTime: `2026-12-1${i}T10:00:00Z` },
            end: { dateTime: `2026-12-1${i}T11:00:00Z` },
            status: "confirmed",
          }))
        );
      globalThis.__GO_TEST_BOUNDARY__ = { googleGateway: gw };

      const resConnected = await workspaceSummaryGet(
        new NextRequest(`http://localhost/api/projects/${project.id}/workspace-summary`),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(resConnected.status).toBe(200);
      const data = (await resConnected.json()) as {
        drive: { nodes: Array<{ code: string; isRetroplanningLocked: boolean; syncMode: string }> };
        gmail: {
          draftFirstEnforced: boolean;
          gmailInboxDraftsUrl: string;
          pennylaneDraftsCount: number;
          weeklyDraftsCount: number;
          totalDraftsCount: number;
          latestWeeklyDraftId: string | null;
        };
        calendar: {
          isSecondaryCalendar: boolean;
          liveEventsAvailable: boolean;
          events: Array<{ id: string; source: string }>;
        };
        r4Compliance: {
          retroplanningLocked: boolean;
          retroplanningNodeCode: string;
          retroplanningPolicy: string;
          gmailDraftFirstOnly: boolean;
          invoicesHtOnly: boolean;
          prodImmutableIds: string[];
        };
      };

      const codes = data.drive.nodes.map((n) => n.code);
      expect(codes).toEqual(["001.1", "001.3", "002.1", "002.3", "003.2", "006.2", "006.3"]);
      const node0021 = data.drive.nodes.find((n) => n.code === "002.1");
      expect(node0021?.isRetroplanningLocked).toBe(true);
      expect(node0021?.syncMode).toBe("NO_PERMANENT_EXT_SYNC");

      expect(data.gmail.draftFirstEnforced).toBe(true);
      expect(data.gmail.gmailInboxDraftsUrl).toContain("#drafts");
      expect(data.gmail.pennylaneDraftsCount).toBe(1);
      expect(data.gmail.weeklyDraftsCount).toBe(1);
      expect(data.gmail.totalDraftsCount).toBe(2);
      expect(data.gmail.latestWeeklyDraftId).toBe(weekly.gmailDraftId);

      expect(listEventsSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          calendarId: "c_secondary_project_326910@group.calendar.google.com",
        })
      );
      expect(data.calendar.isSecondaryCalendar).toBe(true);
      expect(data.calendar.liveEventsAvailable).toBe(true);
      expect(data.calendar.events).toHaveLength(5);
      expect(data.calendar.events[0].source).toBe("google");

      expect(data.r4Compliance.retroplanningLocked).toBe(true);
      expect(data.r4Compliance.retroplanningNodeCode).toBe("002.1");
      expect(data.r4Compliance.retroplanningPolicy).toBe("NO_PERMANENT_EXT_SYNC");
      expect(data.r4Compliance.gmailDraftFirstOnly).toBe(true);
      expect(data.r4Compliance.invoicesHtOnly).toBe(true);
      expect(data.r4Compliance.prodImmutableIds.length).toBeGreaterThan(0);

      // Disconnected Google OAuth -> graceful 200 DB fallback
      delete process.env.TEST_BOUNDARY_HARNESS;
      globalThis.__GO_TEST_BOUNDARY__ = undefined;
      vi.spyOn(prisma.googleConnection, "findFirst").mockResolvedValue(null);

      const resFallback = await workspaceSummaryGet(
        new NextRequest(`http://localhost/api/projects/${project.id}/workspace-summary`),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(resFallback.status).toBe(200);
      const fallbackData = (await resFallback.json()) as {
        calendar: {
          liveEventsAvailable: boolean;
          events: Array<{ summary: string; source: string }>;
        };
      };
      expect(fallbackData.calendar.liveEventsAvailable).toBe(false);
      expect(fallbackData.calendar.events).toHaveLength(1);
      expect(fallbackData.calendar.events[0]).toMatchObject({
        summary: "Local Fallback Event",
        source: "local_db",
      });
    });

    it("never calls CalendarAdapter.listEvents on 'primary' calendar", async () => {
      const { project, gw } = await seedSandboxProject({
        codeProjet: "326911",
        client: "Primary Block Co",
        nomJeu: "Valorant",
        calendarId: "primary",
      });

      process.env.TEST_BOUNDARY_HARNESS = "1";
      const listEventsSpy = vi.spyOn(gw.calendar, "listEvents");
      globalThis.__GO_TEST_BOUNDARY__ = { googleGateway: gw };

      const res = await workspaceSummaryGet(
        new NextRequest(`http://localhost/api/projects/${project.id}/workspace-summary`),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        calendar: { isSecondaryCalendar: boolean; calendarUrl: string | null };
      };
      expect(data.calendar.isSecondaryCalendar).toBe(false);
      expect(data.calendar.calendarUrl).toBeNull();
      expect(listEventsSpy).not.toHaveBeenCalled();
    });
  });

  // 6. GET/POST /api/projects/[id]/docs
  describe("6. GET/POST /api/projects/[id]/docs", () => {
    it("creates & appends Docs, lists & previews, and enforces EXT/CP/PROD/cross-project/412 guards", async () => {
      const { project, gw } = await seedSandboxProject({
        codeProjet: "326920",
        client: "Docs Client",
        nomJeu: "Rocket League",
      });
      const { project: otherProject } = await seedSandboxProject({
        codeProjet: "326921",
        client: "Other Client",
        nomJeu: "LoL",
        gateway: gw,
      });

      // Disconnected Google -> POST returns 412
      delete process.env.TEST_BOUNDARY_HARNESS;
      vi.spyOn(prisma.googleConnection, "findFirst").mockResolvedValue(null);
      const res412 = await docsPost(
        new NextRequest(`http://localhost/api/projects/${project.id}/docs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            folderCode: "002.3",
            title: "CR Test 412",
          }),
        }),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(res412.status).toBe(412);

      // Connected Google double
      vi.restoreAllMocks();
      process.env.TEST_BOUNDARY_HARNESS = "1";
      globalThis.__GO_TEST_BOUNDARY__ = { googleGateway: gw };

      // Create valid doc in 002.3
      const createRes = await docsPost(
        new NextRequest(`http://localhost/api/projects/${project.id}/docs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            folderCode: "02.3",
            title: "CR Kickoff CP 326920",
            paragraphs: ["Décision 1 validée"],
          }),
        }),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(createRes.status).toBe(201);
      const createdJson = (await createRes.json()) as {
        document: { documentId: string; title: string };
        folderCode: string;
      };
      expect(createdJson.folderCode).toBe("002.3");
      const docId = createdJson.document.documentId;

      // Append paragraphs
      const appendRes = await docsPost(
        new NextRequest(`http://localhost/api/projects/${project.id}/docs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "append",
            documentId: docId,
            paragraphs: ["Suite du CR"],
          }),
        }),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(appendRes.status).toBe(200);

      // GET listing in 002.3
      const listRes = await docsGet(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/docs?folderCode=02.3`
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(listRes.status).toBe(200);
      const listJson = (await listRes.json()) as {
        source: string;
        docs: Array<{ id: string; folderCode: string }>;
      };
      expect(listJson.source).toBe("drive");
      expect(listJson.docs.some((d) => d.id === docId)).toBe(true);

      // GET preview summary
      const previewRes = await docsGet(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/docs?documentId=${docId}`
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(previewRes.status).toBe(200);
      const previewJson = (await previewRes.json()) as {
        preview: { paragraphs: string[]; wordCount: number };
      };
      expect(previewJson.preview.paragraphs).toEqual([
        "Décision 1 validée",
        "Suite du CR",
      ]);

      // Reject cross-project documentId preview -> 403
      const crossPreviewRes = await docsGet(
        new NextRequest(
          `http://localhost/api/projects/${otherProject.id}/docs?documentId=${docId}`
        ),
        { params: Promise.resolve({ id: otherProject.id }) }
      );
      expect(crossPreviewRes.status).toBe(403);

      // Reject EXT.* folder -> 403
      const extRes = await docsPost(
        new NextRequest(`http://localhost/api/projects/${project.id}/docs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            folderCode: "EXT.01",
            title: "Direct EXT Forbidden",
          }),
        }),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(extRes.status).toBe(403);

      // Reject foreign CP in title -> 409 CP_CONFLICT
      const cpRes = await docsPost(
        new NextRequest(`http://localhost/api/projects/${project.id}/docs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            folderCode: "003.1",
            title: "Reco CP 326999",
          }),
        }),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(cpRes.status).toBe(409);
      expect(((await cpRes.json()) as { code: string }).code).toBe("CP_CONFLICT");

      // Reject PROD folderId -> 403 SANDBOX_VIOLATION
      const prodRes = await docsPost(
        new NextRequest(`http://localhost/api/projects/${project.id}/docs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            folderId: PROD_ROOT_FOLDER_ID,
            title: "PROD Forbidden",
          }),
        }),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(prodRes.status).toBe(403);
      expect(((await prodRes.json()) as { code: string }).code).toBe(
        "SANDBOX_VIOLATION"
      );

      // Reject action: "append" on EXT.* DriveNode -> 403 INTERNAL_ONLY_EXT_SYNC_FORBIDDEN
      const extFolder = await prisma.driveNode.findFirst({
        where: { projectId: project.id, code: "EXT.01" },
      });
      await prisma.driveNode.create({
        data: {
          projectId: project.id,
          code: "EXT.01.doc.123",
          name: "Doc EXT Interdit",
          driveFileId: "ext_doc_append_forbidden",
          parentNodeId: extFolder?.id ?? null,
          isFolder: false,
          mimeType: "application/vnd.google-apps.document",
        },
      });
      const extAppendRes = await docsPost(
        new NextRequest(`http://localhost/api/projects/${project.id}/docs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "append",
            documentId: "ext_doc_append_forbidden",
            paragraphs: ["Tentative append sur EXT"],
          }),
        }),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(extAppendRes.status).toBe(403);
      expect(((await extAppendRes.json()) as { code: string }).code).toBe(
        "INTERNAL_ONLY_EXT_SYNC_FORBIDDEN"
      );
    });
  });

  // 7. GET/POST /api/projects/[id]/drive/files
  describe("7. GET/POST /api/projects/[id]/drive/files", () => {
    it("uploads files, normalizes 01..06 codes, streams inline preview, and enforces 002.1 lock, EXT, PROD, CP & cross-project guards", async () => {
      const { project, gw } = await seedSandboxProject({
        codeProjet: "326930",
        client: "Drive Files Co",
        nomJeu: "CS2",
      });
      const { project: otherProject } = await seedSandboxProject({
        codeProjet: "326931",
        client: "Other Drive Co",
        nomJeu: "Apex",
        gateway: gw,
      });

      process.env.TEST_BOUNDARY_HARNESS = "1";
      globalThis.__GO_TEST_BOUNDARY__ = { googleGateway: gw };

      // Multipart upload to 004.2 (normalized from 04.2)
      const form = new FormData();
      form.append(
        "file",
        new File([new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52])], "brief_326930.pdf", {
          type: "application/pdf",
        })
      );
      form.append("nodeCode", "04.2");

      const uploadRes = await driveFilesPost(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files`,
          { method: "POST", body: form }
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(uploadRes.status).toBe(201);
      const uploadedJson = (await uploadRes.json()) as {
        file: { id: string; nodeCode: string; name: string };
      };
      expect(uploadedJson.file.nodeCode).toBe("004.2");
      const fileId = uploadedJson.file.id;

      // Reject EXT.* upload -> 403
      const extUpload = await driveFilesPost(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nodeCode: "EXT.03",
              filename: "ext.pdf",
              contentText: "hello",
            }),
          }
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(extUpload.status).toBe(403);

      // Reject allowPermanentExtSync: true on 002.1 -> 403 RETROPLANNING_PERMANENT_EXT_SYNC_FORBIDDEN
      const lockRejectRes = await driveFilesPost(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nodeCode: "002.1",
              filename: "retro.xlsx",
              contentText: "data",
              allowPermanentExtSync: true,
            }),
          }
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(lockRejectRes.status).toBe(403);
      expect(((await lockRejectRes.json()) as { code: string }).code).toBe(
        "RETROPLANNING_PERMANENT_EXT_SYNC_FORBIDDEN"
      );

      // Valid internal upload to 002.1 forces isExtEligible: false & allowPermanentExtSync: false
      const valid0021Res = await driveFilesPost(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nodeCode: "02.1",
              filename: "retro_interne.txt",
              contentText: "interne uniquement",
            }),
          }
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(valid0021Res.status).toBe(201);
      const valid0021Json = (await valid0021Res.json()) as {
        file: {
          isRetroplanningLocked: boolean;
          isExtEligible: boolean;
          allowPermanentExtSync: boolean;
        };
        driveNodeId: string;
      };
      expect(valid0021Json.file.isRetroplanningLocked).toBe(true);
      expect(valid0021Json.file.isExtEligible).toBe(false);
      expect(valid0021Json.file.allowPermanentExtSync).toBe(false);
      const db0021Node = await prisma.driveNode.findUniqueOrThrow({
        where: { id: valid0021Json.driveNodeId },
        include: { syncStatus: true },
      });
      expect(db0021Node.isExtEligible).toBe(false);
      expect(db0021Node.syncStatus?.allowPermanentExtSync).toBe(false);

      // Reject PROD_IMMUTABLE_IDS -> 403 SANDBOX_VIOLATION
      const prodUpload = await driveFilesPost(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              folderId: PROD_ROOT_FOLDER_ID,
              filename: "prod.pdf",
              contentText: "x",
            }),
          }
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(prodUpload.status).toBe(403);
      expect(((await prodUpload.json()) as { code: string }).code).toBe(
        "SANDBOX_VIOLATION"
      );

      // Reject foreign CP -> 409 CP_CONFLICT
      const cpUpload = await driveFilesPost(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nodeCode: "001.3",
              filename: "Facture_326999.pdf",
              contentText: "pdf",
            }),
          }
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(cpUpload.status).toBe(409);

      // List files with 04.2 normalization
      const listRes = await driveFilesGet(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files?nodeCode=04.2`
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(listRes.status).toBe(200);
      const listJson = (await listRes.json()) as {
        source: string;
        files: Array<{ id: string; nodeCode: string }>;
      };
      expect(listJson.source).toBe("drive");
      expect(listJson.files.some((f) => f.id === fileId)).toBe(true);

      // Inline preview stream
      const previewRes = await driveFilesGet(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files?fileId=${fileId}`
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(previewRes.status).toBe(200);
      expect(previewRes.headers.get("Content-Disposition")).toContain("inline");
      expect(previewRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(previewRes.headers.get("Content-Type")).toBe("application/pdf");

      // Cross-project fileId preview -> 403
      const crossPreview = await driveFilesGet(
        new NextRequest(
          `http://localhost/api/projects/${otherProject.id}/drive/files?fileId=${fileId}`
        ),
        { params: Promise.resolve({ id: otherProject.id }) }
      );
      expect(crossPreview.status).toBe(403);

      // Google Doc summary via ?format=summary on /drive/files
      const folder0031 = await prisma.driveNode.findFirstOrThrow({
        where: { projectId: project.id, code: "003.1" },
      });
      const createdDoc = await gw.docs.createDocument({
        title: "Reco Drive Summary",
        parentId: folder0031.driveFileId!,
        paragraphs: ["Paragraphe résumé"],
      });
      const docSummaryRes = await driveFilesGet(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files?fileId=${createdDoc.documentId}&format=summary`
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(docSummaryRes.status).toBe(200);
      const docSummaryJson = (await docSummaryRes.json()) as {
        summary: { title: string; paragraphs: string[] };
      };
      expect(docSummaryJson.summary.title).toBe("Reco Drive Summary");
      expect(docSummaryJson.summary.paragraphs).toEqual(["Paragraphe résumé"]);

      // DB fallback when Google OAuth is disconnected -> 200 and excludes EXT.* nodes when unscoped
      const extFolder = await prisma.driveNode.findFirst({
        where: { projectId: project.id, code: "EXT.01" },
      });
      await prisma.driveNode.create({
        data: {
          projectId: project.id,
          code: "EXT.01.file.999",
          name: "export_client_ext.pdf",
          driveFileId: "ext_fallback_leak_probe",
          parentNodeId: extFolder?.id ?? null,
          isFolder: false,
          mimeType: "application/pdf",
        },
      });

      delete process.env.TEST_BOUNDARY_HARNESS;
      globalThis.__GO_TEST_BOUNDARY__ = undefined;
      vi.spyOn(prisma.googleConnection, "findFirst").mockResolvedValue(null);
      const fallbackListRes = await driveFilesGet(
        new NextRequest(
          `http://localhost/api/projects/${project.id}/drive/files?nodeCode=04.2`
        ),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(fallbackListRes.status).toBe(200);
      const fallbackListJson = (await fallbackListRes.json()) as {
        source: string;
        files: Array<{ id: string; nodeCode: string }>;
      };
      expect(fallbackListJson.source).toBe("db_fallback");
      expect(fallbackListJson.files.some((f) => f.id === fileId)).toBe(true);

      const unscopedFallbackRes = await driveFilesGet(
        new NextRequest(`http://localhost/api/projects/${project.id}/drive/files`),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(unscopedFallbackRes.status).toBe(200);
      const unscopedFallbackJson = (await unscopedFallbackRes.json()) as {
        source: string;
        files: Array<{ id: string; nodeCode: string }>;
      };
      expect(unscopedFallbackJson.source).toBe("db_fallback");
      expect(unscopedFallbackJson.files.some((f) => f.id === fileId)).toBe(true);
      expect(
        unscopedFallbackJson.files.some(
          (f) =>
            f.id === "ext_fallback_leak_probe" || f.nodeCode.startsWith("EXT.")
        )
      ).toBe(false);
    });
  });

  // 8. GET /api/projects R4 Budget 4-State Cent-Boundary Precision
  describe("8. GET /api/projects R4 budget cent-boundary precision", () => {
    it("classifies 899.90, 900.00, 999.90, 1000.00, and 1000.10 over 1000.00 strictly in cents", async () => {
      const cases = [
        { cp: "326941", actual: 899.9 },
        { cp: "326942", actual: 900.0 },
        { cp: "326943", actual: 999.9 },
        { cp: "326944", actual: 1000.0 },
        { cp: "326945", actual: 1000.1 },
      ] as const;

      const ids = new Map<number, string>();
      for (const c of cases) {
        const p = await prisma.project.create({
          data: {
            codeProjet: c.cp,
            client: `Budget Precision ${c.cp}`,
            nomJeu: "Fortnite",
            isSandbox: true,
          },
        });
        createdProjectIds.push(p.id);
        ids.set(c.actual, p.id);
        await prisma.budgetLine.create({
          data: {
            projectId: p.id,
            category: "PRODUCTION",
            objet: "Ligne Précision",
            expenseType: "Externe",
            saleTotalHt: 2000,
            preOpUnitCost: 1000,
            preOpTotalHt: 1000,
            postOpQty: 1,
            postOpDays: 1,
            postOpUnitCost: c.actual,
            postOpTotalHt: c.actual,
          },
        });
      }

      const res = await projectsGet(
        new NextRequest("http://localhost/api/projects")
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        projects: Array<{
          id: string;
          health: "SAIN" | "VIGILANCE" | "CRITIQUE";
          healthReasons: string[];
          budget: { consumedPct: number; budgetAlertCount: number };
        }>;
      };

      const p8999 = data.projects.find((p) => p.id === ids.get(899.9))!;
      expect(p8999.health).toBe("SAIN");
      expect(p8999.budget.consumedPct).toBe(89);
      expect(p8999.budget.budgetAlertCount).toBe(0);
      expect(p8999.healthReasons.join(" ")).not.toContain("90%");

      const p9000 = data.projects.find((p) => p.id === ids.get(900.0))!;
      expect(p9000.health).toBe("VIGILANCE");
      expect(p9000.budget.consumedPct).toBe(90);
      expect(p9000.budget.budgetAlertCount).toBe(1);

      const p9999 = data.projects.find((p) => p.id === ids.get(999.9))!;
      expect(p9999.health).toBe("VIGILANCE");
      expect(p9999.budget.consumedPct).toBe(99);
      expect(p9999.budget.budgetAlertCount).toBe(1);
      expect(p9999.healthReasons).toContain("Budget à 99% (seuil 90%)");
      expect(p9999.healthReasons.join(" ")).not.toContain("soldé à 100%");

      const p10000 = data.projects.find((p) => p.id === ids.get(1000.0))!;
      expect(p10000.health).toBe("SAIN");
      expect(p10000.budget.consumedPct).toBe(100);
      expect(p10000.budget.budgetAlertCount).toBe(0);
      expect(p10000.healthReasons).toContain("Budget soldé à 100%");

      const p10001 = data.projects.find((p) => p.id === ids.get(1000.1))!;
      expect(p10001.health).toBe("CRITIQUE");
      expect(p10001.budget.consumedPct).toBe(101);
      expect(p10001.budget.budgetAlertCount).toBe(1);
    });
  });
});
