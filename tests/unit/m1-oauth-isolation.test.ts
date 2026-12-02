import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { encryptSecret } from "@/lib/crypto";
import { PreconditionError } from "@/lib/errors";
import {
  getAuthenticatedOAuth2Client,
  resolveGoogleConnection,
} from "@/lib/google/oauth";

describe("M1 OAuth Fallback Hardening & User Isolation", () => {
  let tempDir: string;
  let prisma: PrismaClient;
  const origClientId = process.env.GOOGLE_CLIENT_ID;
  const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "go-m1-oauth-"));
    const dbPath = path.join(tempDir, "test.db");
    const baseDb = path.join(process.cwd(), "prisma", "test.db");
    if (fs.existsSync(baseDb)) {
      fs.copyFileSync(baseDb, dbPath);
    } else {
      execFileSync("npx.cmd", ["prisma", "db", "push", "--skip-generate"], {
        env: { ...process.env, DATABASE_URL: `file:${dbPath}` },
      });
    }
    prisma = new PrismaClient({
      datasources: { db: { url: `file:${dbPath}` } },
    });
    process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
  });

  beforeEach(async () => {
    await prisma.googleConnection.deleteMany({});
    await prisma.user.deleteMany({});
  });

  afterAll(async () => {
    if (origClientId !== undefined) {
      process.env.GOOGLE_CLIENT_ID = origClientId;
    } else {
      delete process.env.GOOGLE_CLIENT_ID;
    }
    if (origClientSecret !== undefined) {
      process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
    } else {
      delete process.env.GOOGLE_CLIENT_SECRET;
    }
    await prisma.$disconnect();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("returns the signed-in user's own GoogleConnection", async () => {
    const userA = await prisma.user.create({
      data: { email: "alice@gamersorigin.com", name: "Alice" },
    });
    const userB = await prisma.user.create({
      data: { email: "bob@gamersorigin.com", name: "Bob" },
    });

    await prisma.googleConnection.create({
      data: {
        userId: userA.id,
        userEmail: userA.email,
        accessTokenEnc: encryptSecret("token-alice"),
        refreshTokenEnc: encryptSecret("refresh-alice"),
        expiresAt: new Date(Date.now() + 3600_000),
        scope: "openid email profile",
      },
    });
    await prisma.googleConnection.create({
      data: {
        userId: userB.id,
        userEmail: userB.email,
        accessTokenEnc: encryptSecret("token-bob"),
        refreshTokenEnc: encryptSecret("refresh-bob"),
        expiresAt: new Date(Date.now() + 3600_000),
        scope: "openid email profile",
      },
    });

    const client = await getAuthenticatedOAuth2Client(prisma, undefined, userA.id);
    expect(client.userEmail).toBe("alice@gamersorigin.com");
  });

  it("blocks cross-user fallback with 412 GOOGLE_NOT_CONNECTED when userA has no connection", async () => {
    const userA = await prisma.user.create({
      data: { email: "alice@gamersorigin.com", name: "Alice" },
    });
    const userB = await prisma.user.create({
      data: { email: "bob@gamersorigin.com", name: "Bob" },
    });

    await prisma.googleConnection.create({
      data: {
        userId: userB.id,
        userEmail: userB.email,
        accessTokenEnc: encryptSecret("token-bob"),
        refreshTokenEnc: encryptSecret("refresh-bob"),
        expiresAt: new Date(Date.now() + 3600_000),
        scope: "openid email profile",
      },
    });

    await expect(
      getAuthenticatedOAuth2Client(prisma, undefined, userA.id)
    ).rejects.toThrow(PreconditionError);

    try {
      await getAuthenticatedOAuth2Client(prisma, undefined, userA.id);
    } catch (err) {
      expect((err as PreconditionError).httpStatus).toBe(412);
      expect((err as PreconditionError).code).toBe("GOOGLE_NOT_CONNECTED");
    }

    // Only explicit opt-in allows cross-user fallback
    const explicitFallback = await getAuthenticatedOAuth2Client(
      prisma,
      undefined,
      userA.id,
      { allowCrossUserFallback: true }
    );
    expect(explicitFallback.userEmail).toBe("bob@gamersorigin.com");
  });

  it("resolves an unlinked (userId: null) connection matching the user's own email", async () => {
    const userA = await prisma.user.create({
      data: { email: "alice@lintrus.fr", name: "Alice" },
    });
    const userB = await prisma.user.create({
      data: { email: "bob@lintrus.fr", name: "Bob" },
    });

    await prisma.googleConnection.create({
      data: {
        userId: userB.id,
        userEmail: userB.email,
        accessTokenEnc: encryptSecret("token-bob"),
        refreshTokenEnc: encryptSecret("refresh-bob"),
        expiresAt: new Date(Date.now() + 3600_000),
        scope: "openid email profile",
      },
    });
    await prisma.googleConnection.create({
      data: {
        userId: null,
        userEmail: userA.email,
        accessTokenEnc: encryptSecret("token-alice-unlinked"),
        refreshTokenEnc: encryptSecret("refresh-alice-unlinked"),
        expiresAt: new Date(Date.now() + 3600_000),
        scope: "openid email profile",
      },
    });

    const client = await getAuthenticatedOAuth2Client(prisma, undefined, userA.id);
    expect(client.userEmail).toBe("alice@lintrus.fr");
  });

  it("preserves latest connection fallback when userId is null/undefined (system/cron/webhook) unless disabled", async () => {
    const userB = await prisma.user.create({
      data: { email: "service@gamersorigin.com", name: "Service" },
    });
    await prisma.googleConnection.create({
      data: {
        userId: userB.id,
        userEmail: userB.email,
        accessTokenEnc: encryptSecret("token-service"),
        refreshTokenEnc: encryptSecret("refresh-service"),
        expiresAt: new Date(Date.now() + 3600_000),
        scope: "openid email profile",
      },
    });

    const systemClient = await getAuthenticatedOAuth2Client(prisma, undefined, null);
    expect(systemClient.userEmail).toBe("service@gamersorigin.com");

    const disabledConn = await resolveGoogleConnection(prisma, null, {
      allowCrossUserFallback: false,
    });
    expect(disabledConn).toBeNull();
  });

  it("treats blank/whitespace userId strings as an empty interactive caller rather than falling back to another user's connection", async () => {
    const userB = await prisma.user.create({
      data: { email: "service@gamersorigin.com", name: "Service" },
    });
    await prisma.googleConnection.create({
      data: {
        userId: userB.id,
        userEmail: userB.email,
        accessTokenEnc: encryptSecret("token-service"),
        refreshTokenEnc: encryptSecret("refresh-service"),
        expiresAt: new Date(Date.now() + 3600_000),
        scope: "openid email profile",
      },
    });

    expect(await resolveGoogleConnection(prisma, "")).toBeNull();
    expect(await resolveGoogleConnection(prisma, "   ")).toBeNull();

    await expect(
      getAuthenticatedOAuth2Client(prisma, undefined, "")
    ).rejects.toMatchObject({
      httpStatus: 412,
      code: "GOOGLE_NOT_CONNECTED",
    });
    await expect(
      getAuthenticatedOAuth2Client(prisma, undefined, "   ")
    ).rejects.toMatchObject({
      httpStatus: 412,
      code: "GOOGLE_NOT_CONNECTED",
    });
  });
});
