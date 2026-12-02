import { google } from "googleapis";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { USER_SESSION_COOKIE } from "@/lib/auth/session";
import { OAUTH_STATE_COOKIE_NAME } from "@/lib/google/oauth";
import { PROD_IMMUTABLE_IDS } from "@/lib/google/sandbox-guard";
import {
  createMinimalPdfBuffer,
  formDataRequest,
  jsonRequest,
  setupIntegrationHarness,
  type IntegrationHarness,
} from "./helpers/test-harness";

vi.mock("@/lib/prisma", async () => {
  const { getSharedInMemoryPrisma } = await import("./helpers/test-harness");
  return { prisma: getSharedInMemoryPrisma() };
});

vi.mock("next/headers", async () => {
  const { getTestCookieStore } = await import("./helpers/test-harness");
  return { cookies: async () => getTestCookieStore() };
});

import { GET as getOAuthCallback } from "@/app/api/auth/google/callback/route";
import { POST as postBudget } from "@/app/api/projects/[id]/budget/route";
import { POST as postInvoice } from "@/app/api/projects/[id]/invoices/route";
import { POST as postIsolationCheck } from "@/app/api/projects/[id]/isolation/check/route";
import { POST as postQuotes } from "@/app/api/projects/[id]/quotes/route";
import {
  DELETE as deleteQuote,
  PATCH as patchQuote,
} from "@/app/api/projects/[id]/quotes/[quoteId]/route";
import { POST as postBootstrapSandbox } from "@/app/api/projects/bootstrap-sandbox/route";
import { POST as postProject } from "@/app/api/projects/route";
import { POST as postWeeklyBackupSchedule } from "@/app/api/schedules/weekly-backup/route";
import { GET as getSettings, POST as postSettings } from "@/app/api/settings/route";

describe("Tier 2 — Prisma Fidelity & Additional Route Contracts (OAuth Callback, Quotes PATCH/DELETE, Settings, Isolation Check, Bootstrap, Weekly Schedule)", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    vi.restoreAllMocks();
    harness.teardown();
  });

  it("enforces InMemoryPrismaClient fidelity: distinct, Date in/not/notIn, explicit unsupported errors, P2003 FK, and concurrent $transaction isolation", async () => {
    const project = await harness.prisma.project.create({
      data: { codeProjet: "326901", client: "Fidelity", nomJeu: "Fortnite" },
    });

    const d1 = new Date("2027-02-01T00:00:00.000Z");
    const d2 = new Date("2027-02-10T00:00:00.000Z");
    const d3 = new Date("2027-02-20T00:00:00.000Z");

    await harness.prisma.retroTask.create({
      data: {
        projectId: project.id,
        phase: "Pré-prod",
        tache: "Brief",
        startDate: d1,
      },
    });
    await harness.prisma.retroTask.create({
      data: {
        projectId: project.id,
        phase: "Pré-prod",
        tache: "Casting",
        startDate: d2,
      },
    });
    await harness.prisma.retroTask.create({
      data: {
        projectId: project.id,
        phase: "Prod",
        tache: "Build",
        startDate: d3,
      },
    });

    // distinct in findMany (matches src/app/page.tsx:273)
    const distinctPhases = await harness.prisma.retroTask.findMany({
      where: { projectId: project.id },
      select: { phase: true },
      distinct: ["phase"],
      orderBy: [{ createdAt: "asc" }],
    });
    expect(distinctPhases.map((r) => r.phase)).toEqual(["Pré-prod", "Prod"]);

    // Date equality in where.in, where.not, where.notIn (using fresh Date instances)
    const inMatches = await harness.prisma.retroTask.findMany({
      where: {
        projectId: project.id,
        startDate: { in: [new Date(d1.getTime()), new Date(d3.getTime())] },
      },
    });
    expect(inMatches.map((t) => t.tache).sort()).toEqual(["Brief", "Build"]);

    const notMatch = await harness.prisma.retroTask.findMany({
      where: {
        projectId: project.id,
        startDate: { not: new Date(d2.getTime()) },
      },
    });
    expect(notMatch.map((t) => t.tache).sort()).toEqual(["Brief", "Build"]);

    const notInMatch = await harness.prisma.retroTask.findMany({
      where: {
        projectId: project.id,
        startDate: { notIn: [new Date(d1.getTime()), new Date(d2.getTime())] },
      },
    });
    expect(notInMatch.map((t) => t.tache)).toEqual(["Build"]);

    // groupBy works and throws explicitly on unsupported having
    const grouped = await harness.prisma.retroTask.groupBy({
      by: ["phase"],
      where: { projectId: project.id },
      _count: { id: true },
    });
    expect(grouped).toHaveLength(2);
    await expect(
      harness.prisma.retroTask.groupBy({
        by: ["phase"],
        having: { id: { _count: { gt: 1 } } } as never,
      })
    ).rejects.toThrow(/Unsupported groupBy\.having/);

    // Explicit error on unsupported nested relation write & many-relation orderBy
    await expect(
      harness.prisma.project.create({
        data: {
          codeProjet: "326902",
          client: "Nested",
          nomJeu: "LoL",
          budgetLines: { create: [{ category: "PROD", objet: "X" }] },
        } as never,
      })
    ).rejects.toThrow(/Unsupported nested relation write/);

    await expect(
      harness.prisma.project.findMany({
        orderBy: { budgetLines: { _count: "desc" } } as never,
      })
    ).rejects.toThrow(/Unsupported nested orderBy/);

    // P2003 Foreign key enforcement on dangling foreign keys
    await expect(
      harness.prisma.budgetLine.create({
        data: {
          projectId: "nonexistent_project_id",
          category: "PROD",
          objet: "Dangling",
        },
      })
    ).rejects.toMatchObject({ code: "P2003" });

    // Concurrent $transaction isolation: txA rolls back after delay; txB commits cleanly without being clobbered
    const txA = harness.prisma
      .$transaction(async (tx) => {
        await tx.user.create({
          data: { email: "txa-rollback@gamersorigin.com", name: "TxA" },
        });
        await new Promise((r) => setTimeout(r, 15));
        throw new Error("FORCE_TXA_ROLLBACK");
      })
      .catch((e: Error) => e.message);

    const txB = harness.prisma.$transaction(async (tx) => {
      await new Promise((r) => setTimeout(r, 5));
      return tx.user.create({
        data: { email: "txb-commit@gamersorigin.com", name: "TxB" },
      });
    });

    const [resA, resB] = await Promise.all([txA, txB]);
    expect(resA).toBe("FORCE_TXA_ROLLBACK");
    expect(resB.email).toBe("txb-commit@gamersorigin.com");

    const users = await harness.prisma.user.findMany();
    expect(users.map((u) => u.email)).toEqual(["txb-commit@gamersorigin.com"]);
  });

  it("enforces CSRF state, error params, and @gamersorigin.com/@lintrus.fr domain gate on GET /api/auth/google/callback", async () => {
    process.env.GOOGLE_CLIENT_ID = "client-id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "client-secret";

    // 1. OAuth error param -> 400 GOOGLE_OAUTH_DENIED
    const deniedRes = await getOAuthCallback(
      new NextRequest("http://localhost/api/auth/google/callback?error=access_denied")
    );
    expect(deniedRes.status).toBe(400);
    expect(((await deniedRes.json()) as { code?: string }).code).toBe(
      "GOOGLE_OAUTH_DENIED"
    );

    // 2. Missing code -> 400 OAUTH_CODE_MISSING
    const noCodeRes = await getOAuthCallback(
      new NextRequest("http://localhost/api/auth/google/callback?state=abc")
    );
    expect(noCodeRes.status).toBe(400);
    expect(((await noCodeRes.json()) as { code?: string }).code).toBe(
      "OAUTH_CODE_MISSING"
    );

    // 3. Mismatched CSRF state -> 400 OAUTH_STATE_MISMATCH
    const badStateReq = new NextRequest(
      "http://localhost/api/auth/google/callback?code=auth_code_1&state=wrong_state",
      { headers: { Cookie: `${OAUTH_STATE_COOKIE_NAME}=expected_state` } }
    );
    const badStateRes = await getOAuthCallback(badStateReq);
    expect(badStateRes.status).toBe(400);
    expect(((await badStateRes.json()) as { code?: string }).code).toBe(
      "OAUTH_STATE_MISMATCH"
    );

    // Stub OAuth2 token exchange + userinfo for domain gate tests
    vi.spyOn(google.auth.OAuth2.prototype, "getToken").mockResolvedValue({
      tokens: {
        access_token: "acc_test_1",
        refresh_token: "ref_test_1",
        expiry_date: Date.now() + 3600_000,
        scope:
          "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/gmail.compose",
      },
    } as never);

    let mockEmail = "external@gmail.com";
    let mockName = "External Hacker";
    vi.spyOn(google, "oauth2").mockImplementation(
      () =>
        ({
          userinfo: {
            get: async () => ({
              data: { email: mockEmail, name: mockName },
            }),
          },
        }) as never
    );

    // 4. Disallowed domain -> 403 EMAIL_DOMAIN_FORBIDDEN (and no user created)
    const forbiddenReq = new NextRequest(
      "http://localhost/api/auth/google/callback?code=auth_code_2&state=valid_csrf",
      { headers: { Cookie: `${OAUTH_STATE_COOKIE_NAME}=valid_csrf` } }
    );
    const forbiddenRes = await getOAuthCallback(forbiddenReq);
    expect(forbiddenRes.status).toBe(403);
    expect(((await forbiddenRes.json()) as { code?: string }).code).toBe(
      "EMAIL_DOMAIN_FORBIDDEN"
    );
    expect(await harness.prisma.user.count()).toBe(0);

    // 5. Allowed @lintrus.fr domain -> redirect + session cookie + linked GoogleConnection
    mockEmail = "crea@lintrus.fr";
    mockName = "L'Intrus Crea";
    const okReq = new NextRequest(
      "http://localhost/api/auth/google/callback?code=auth_code_3&state=valid_csrf_2",
      { headers: { Cookie: `${OAUTH_STATE_COOKIE_NAME}=valid_csrf_2` } }
    );
    const okRes = await getOAuthCallback(okReq);
    expect(okRes.status).toBe(307);
    expect(okRes.headers.get("location")).toContain("/?oauth_status=connected");
    expect(okRes.cookies.get(USER_SESSION_COOKIE)?.value).toBeTruthy();

    const createdUser = await harness.prisma.user.findUnique({
      where: { email: "crea@lintrus.fr" },
    });
    expect(createdUser).not.toBeNull();
    const conn = await harness.prisma.googleConnection.findUnique({
      where: { userEmail: "crea@lintrus.fr" },
    });
    expect(conn?.userId).toBe(createdUser?.id);
  });

  it("enforces 100% HT, IDOR budgetLine protection, invoice relinking, RBAC & delete on /api/projects/[id]/quotes/[quoteId]", async () => {
    const editor = await harness.createUser({
      email: "editor@gamersorigin.com",
      role: "CHEF_DE_PROJET",
    });
    const viewer = await harness.createUser({
      email: "viewer@lintrus.fr",
      role: "MEMBER",
    });

    harness.setSessionUser(editor);
    const p1Res = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326910",
        client: "Quotes Patch Client",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project: p1 } = (await p1Res.json()) as { project: { id: string } };
    const p2Res = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326911",
        client: "Other Project",
        nomJeu: "LoL",
        seedBlankTemplates: false,
      })
    );
    const { project: p2 } = (await p2Res.json()) as { project: { id: string } };

    await harness.prisma.projectMember.create({
      data: { projectId: p1.id, userId: viewer.id, role: "VIEWER" },
    });

    const bl1Res = await postBudget(
      jsonRequest(`http://localhost/api/projects/${p1.id}/budget`, "POST", {
        category: "PROD",
        objet: "Poste Devis",
        preOpTotalHt: 2000,
      }),
      { params: Promise.resolve({ id: p1.id }) }
    );
    const { line: bl1 } = (await bl1Res.json()) as { line: { id: string } };

    const foreignBlRes = await postBudget(
      jsonRequest(`http://localhost/api/projects/${p2.id}/budget`, "POST", {
        category: "PROD",
        objet: "Foreign Poste",
        preOpTotalHt: 1000,
      }),
      { params: Promise.resolve({ id: p2.id }) }
    );
    const { line: foreignBl } = (await foreignBlRes.json()) as {
      line: { id: string };
    };

    const qRes = await postQuotes(
      jsonRequest(`http://localhost/api/projects/${p1.id}/quotes`, "POST", {
        quoteNumber: "DEV-100",
        vendorName: "Studio Alpha",
        amountHt: 1000,
        status: "EN_ATTENTE",
      }),
      { params: Promise.resolve({ id: p1.id }) }
    );
    expect(qRes.status).toBe(201);
    const { quote } = (await qRes.json()) as { quote: { id: string } };

    // Upload 2 invoices on p1 so we can test relinking & unlinking
    const inv1Fd = new FormData();
    inv1Fd.append(
      "file",
      new File(
        [new Uint8Array(createMinimalPdfBuffer(["CP 326910", "Montant HT: 400"]))],
        "inv1.pdf",
        { type: "application/pdf" }
      )
    );
    inv1Fd.append("budgetLineId", bl1.id);
    const inv1Res = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${p1.id}/invoices`, inv1Fd),
      { params: Promise.resolve({ id: p1.id }) }
    );
    const { invoice: inv1 } = (await inv1Res.json()) as { invoice: { id: string } };

    const inv2Fd = new FormData();
    inv2Fd.append(
      "file",
      new File(
        [new Uint8Array(createMinimalPdfBuffer(["CP 326910", "Montant HT: 600"]))],
        "inv2.pdf",
        { type: "application/pdf" }
      )
    );
    inv2Fd.append("budgetLineId", bl1.id);
    const inv2Res = await postInvoice(
      formDataRequest(`http://localhost/api/projects/${p1.id}/invoices`, inv2Fd),
      { params: Promise.resolve({ id: p1.id }) }
    );
    const { invoice: inv2 } = (await inv2Res.json()) as { invoice: { id: string } };

    // VIEWER blocked -> 403 PROJECT_READ_ONLY
    harness.setSessionUser(viewer);
    const viewerPatch = await patchQuote(
      jsonRequest(
        `http://localhost/api/projects/${p1.id}/quotes/${quote.id}`,
        "PATCH",
        { status: "ACCEPTE" }
      ),
      { params: Promise.resolve({ id: p1.id, quoteId: quote.id }) }
    );
    expect(viewerPatch.status).toBe(403);
    expect(((await viewerPatch.json()) as { code?: string }).code).toBe(
      "PROJECT_READ_ONLY"
    );

    // Editor: foreign budgetLineId rejected (400 INVALID_BUDGET_LINE)
    harness.setSessionUser(editor);
    const idorPatch = await patchQuote(
      jsonRequest(
        `http://localhost/api/projects/${p1.id}/quotes/${quote.id}`,
        "PATCH",
        { budgetLineId: foreignBl.id }
      ),
      { params: Promise.resolve({ id: p1.id, quoteId: quote.id }) }
    );
    expect(idorPatch.status).toBe(400);
    expect(((await idorPatch.json()) as { code?: string }).code).toBe(
      "INVALID_BUDGET_LINE"
    );

    // Editor: PATCH with TVA attempt -> forced 100% HT + links inv1
    const patch1 = await patchQuote(
      jsonRequest(
        `http://localhost/api/projects/${p1.id}/quotes/${quote.id}`,
        "PATCH",
        {
          budgetLineId: bl1.id,
          amountHt: 1200.5,
          tvaAmount: 240.1,
          amountTtc: 1440.6,
          status: "ACCEPTE",
          linkedInvoiceIds: [inv1.id],
        }
      ),
      { params: Promise.resolve({ id: p1.id, quoteId: quote.id }) }
    );
    expect(patch1.status).toBe(200);
    const patch1Json = (await patch1.json()) as {
      quote: {
        amountHt: number;
        tvaAmount: number;
        amountTtc: number;
        status: string;
        invoices: Array<{ id: string }>;
      };
    };
    expect(patch1Json.quote.amountHt).toBe(1200.5);
    expect(patch1Json.quote.tvaAmount).toBe(0);
    expect(patch1Json.quote.amountTtc).toBe(1200.5);
    expect(patch1Json.quote.status).toBe("ACCEPTE");
    expect(patch1Json.quote.invoices.map((i) => i.id)).toEqual([inv1.id]);

    // Relink: switch from inv1 to inv2
    const patch2 = await patchQuote(
      jsonRequest(
        `http://localhost/api/projects/${p1.id}/quotes/${quote.id}`,
        "PATCH",
        { linkedInvoiceIds: [inv2.id] }
      ),
      { params: Promise.resolve({ id: p1.id, quoteId: quote.id }) }
    );
    expect(patch2.status).toBe(200);
    const inv1Db = await harness.prisma.invoice.findUniqueOrThrow({
      where: { id: inv1.id },
    });
    const inv2Db = await harness.prisma.invoice.findUniqueOrThrow({
      where: { id: inv2.id },
    });
    expect(inv1Db.quoteId).toBeNull();
    expect(inv2Db.quoteId).toBe(quote.id);

    // Cross-project quote access -> 404 QUOTE_NOT_FOUND
    const wrongProj = await patchQuote(
      jsonRequest(
        `http://localhost/api/projects/${p2.id}/quotes/${quote.id}`,
        "PATCH",
        { status: "REFUSE" }
      ),
      { params: Promise.resolve({ id: p2.id, quoteId: quote.id }) }
    );
    expect(wrongProj.status).toBe(404);

    // DELETE removes quote & logs QUOTE_DELETED
    const delRes = await deleteQuote(
      jsonRequest(
        `http://localhost/api/projects/${p1.id}/quotes/${quote.id}`,
        "DELETE"
      ),
      { params: Promise.resolve({ id: p1.id, quoteId: quote.id }) }
    );
    expect(delRes.status).toBe(200);
    expect(
      await harness.prisma.quote.findUnique({ where: { id: quote.id } })
    ).toBeNull();
    const auditActions = (
      await harness.prisma.auditLog.findMany({ where: { projectId: p1.id } })
    ).map((a) => a.action);
    expect(auditActions).toContain("QUOTE_UPDATED");
    expect(auditActions).toContain("QUOTE_DELETED");
  });

  it("masks secrets on GET /api/settings, skips masked placeholders on POST, and enforces ADMIN RBAC", async () => {
    const admin = await harness.createUser({
      email: "admin@gamersorigin.com",
      role: "ADMIN",
    });
    const member = await harness.createUser({
      email: "member@gamersorigin.com",
      role: "MEMBER",
    });

    harness.setStrictAuth(true);

    // Non-admin blocked on POST /api/settings
    harness.setSessionUser(member);
    const memberPost = await postSettings(
      jsonRequest("http://localhost/api/settings", "POST", {
        geminiApiKey: "AIzaShouldBeBlocked",
      })
    );
    expect(memberPost.status).toBe(403);
    expect(((await memberPost.json()) as { code?: string }).code).toBe(
      "ADMIN_ONLY"
    );

    // Admin persists real secret + Pennylane config
    harness.setSessionUser(admin);
    const secretKey = "AIzaRealSuperSecretIntegrationKey9876";
    const adminPost = await postSettings(
      jsonRequest("http://localhost/api/settings", "POST", {
        geminiApiKey: secretKey,
        googleClientSecret: "GOCSPX-RealSecretValue12345",
      })
    );
    expect(adminPost.status).toBe(200);
    const postJson = (await adminPost.json()) as {
      ok: boolean;
      updatedKeys: string[];
    };
    expect(postJson.ok).toBe(true);
    expect(postJson.updatedKeys).toEqual([
      "GOOGLE_CLIENT_SECRET",
      "GEMINI_API_KEY",
    ]);

    // GET /api/settings never leaks raw secret values
    const getRes = await getSettings();
    expect(getRes.status).toBe(200);
    const rawText = await getRes.text();
    expect(rawText).not.toContain(secretKey);
    expect(rawText).not.toContain("GOCSPX-RealSecretValue12345");

    const settingsJson = JSON.parse(rawText) as {
      envStatus: {
        geminiApiKey: { configured: boolean; source: string; masked: string };
        googleClientSecret: { configured: boolean; source: string; masked: string };
      };
      sandbox: { sandboxMode: boolean; prodImmutableIds: string[] };
    };
    expect(settingsJson.envStatus.geminiApiKey.configured).toBe(true);
    expect(settingsJson.envStatus.geminiApiKey.source).toBe("db");
    expect(settingsJson.envStatus.geminiApiKey.masked).toContain("••••");
    expect(settingsJson.sandbox.sandboxMode).toBe(true);
    expect(settingsJson.sandbox.prodImmutableIds.length).toBeGreaterThan(0);

    // Re-submitting masked placeholder must NOT overwrite stored encrypted secret
    const maskedPost = await postSettings(
      jsonRequest("http://localhost/api/settings", "POST", {
        geminiApiKey: settingsJson.envStatus.geminiApiKey.masked,
      })
    );
    expect(maskedPost.status).toBe(200);
    const maskedJson = (await maskedPost.json()) as { updatedKeys: string[] };
    expect(maskedJson.updatedKeys).toEqual([]);
  });

  it("enforces CP isolation checks and logs CP_CONFLICT_BLOCKED on POST /api/projects/[id]/isolation/check", async () => {
    const pm = await harness.createUser({
      email: "pm@gamersorigin.com",
      role: "CHEF_DE_PROJET",
    });
    const outsider = await harness.createUser({
      email: "outsider@lintrus.fr",
      role: "MEMBER",
    });

    harness.setSessionUser(pm);
    const pRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326920",
        client: "Isolation Route",
        nomJeu: "Fortnite",
        seedBlankTemplates: false,
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    // Clean check (SIRET + date must not false-positive)
    const okRes = await postIsolationCheck(
      jsonRequest(`http://localhost/api/projects/${project.id}/isolation/check`, "POST", {
        extractedCp: "326920",
        rawText: "SIRET 82345678900014 Date 20270515 CP 326920",
        sourceLabel: "invoice-upload",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      ok: boolean;
      result: { hasConflict: boolean };
    };
    expect(okJson.ok).toBe(true);
    expect(okJson.result.hasConflict).toBe(false);

    // Foreign CP -> 409 CP_CONFLICT + AuditLog
    const conflictRes = await postIsolationCheck(
      jsonRequest(`http://localhost/api/projects/${project.id}/isolation/check`, "POST", {
        extractedCp: "326018",
        rawText: "Facture Cristaline 326018",
        sourceLabel: "manual-check",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(conflictRes.status).toBe(409);
    expect(((await conflictRes.json()) as { code?: string }).code).toBe(
      "CP_CONFLICT"
    );

    const logs = await harness.prisma.auditLog.findMany({
      where: { projectId: project.id, action: "CP_CONFLICT_BLOCKED" },
    });
    expect(logs).toHaveLength(1);

    // Outsider blocked
    harness.setSessionUser(outsider);
    const denied = await postIsolationCheck(
      jsonRequest(`http://localhost/api/projects/${project.id}/isolation/check`, "POST", {
        rawText: "326920",
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(denied.status).toBe(403);
  });

  it("bootstraps pilot 326027 sandbox idempotently without mutating PROD on POST /api/projects/bootstrap-sandbox", async () => {
    const admin = await harness.createUser({
      email: "admin-boot@gamersorigin.com",
      role: "ADMIN",
    });
    const member = await harness.createUser({
      email: "member-boot@gamersorigin.com",
      role: "MEMBER",
    });

    harness.setStrictAuth(true);
    harness.setSessionUser(member);
    const denied = await postBootstrapSandbox();
    expect(denied.status).toBe(403);

    harness.setSessionUser(admin);
    const res = await postBootstrapSandbox();
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      project: { id: string; codeProjet: string; isSandbox: boolean };
      internalNodesCount: number;
      externalNodesCount: number;
    };
    expect(json.ok).toBe(true);
    expect(json.project.codeProjet).toBe("326027");
    expect(json.project.isSandbox).toBe(true);
    expect(json.internalNodesCount).toBe(61);
    expect(json.externalNodesCount).toBe(8);

    // PROD immutable IDs were never mutated in Drive double
    for (const prodId of PROD_IMMUTABLE_IDS) {
      expect(
        harness.google.drive.updateCalls.some((c) => c.fileId === prodId)
      ).toBe(false);
    }

    const bootLog = await harness.prisma.auditLog.findFirst({
      where: { projectId: json.project.id, action: "SANDBOX_BOOTSTRAPPED" },
    });
    expect(bootLog).not.toBeNull();
  });

  it("validates CloudEvents headers and persists WEEKLY_SCHEDULE snapshot on POST /api/schedules/weekly-backup", async () => {
    // Missing Vercel Schedule CloudEvent headers -> 400
    const badRes = await postWeeklyBackupSchedule(
      new Request("http://localhost/api/schedules/weekly-backup", {
        method: "POST",
      })
    );
    expect(badRes.status).toBe(400);

    // Valid Vercel Schedule CloudEvent headers -> 200 + BackupSnapshot
    const okRes = await postWeeklyBackupSchedule(
      new Request("http://localhost/api/schedules/weekly-backup", {
        method: "POST",
        headers: {
          "ce-specversion": "1.0",
          "ce-type": "com.vercel.schedule.v1beta",
          "ce-source": "/vercel/schedules",
          "ce-id": "exec_weekly_001",
          "ce-vssscheduledat": "2026-12-07T02:00:00.000Z",
          "ce-vssscheduleid": "sched_weekly_backup",
          "ce-vssschedulename": "weekly-backup",
          "ce-vssnamespace": "go-project-dashboard",
          "ce-vssschedulesource": "vercel.json",
          "ce-vssexpression": "0 2 * * 1",
        },
      })
    );
    expect(okRes.status).toBe(200);

    const snapshot = await harness.prisma.backupSnapshot.findUnique({
      where: { executionId: "exec_weekly_001" },
    });
    expect(snapshot).not.toBeNull();
    expect(snapshot?.trigger).toBe("WEEKLY_SCHEDULE");
    expect(snapshot?.createdBy).toBe("schedule:weekly-backup");
  });
});
