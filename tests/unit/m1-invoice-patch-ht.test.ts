import { NextRequest } from "next/server";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

const hoisted = await vi.hoisted(async () => {
  const { execFileSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { PrismaClient } = await import("@prisma/client");
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "go-m1-inv-patch-"));
  const dbPath = path.join(tempDir, "test.db");
  const baseDb = path.join(process.cwd(), "prisma", "test.db");
  if (fs.existsSync(baseDb)) {
    fs.copyFileSync(baseDb, dbPath);
  } else {
    execFileSync("npx.cmd", ["prisma", "db", "push", "--skip-generate"], {
      env: { ...process.env, DATABASE_URL: `file:${dbPath}` },
    });
  }
  const prismaClient = new PrismaClient({
    datasources: { db: { url: `file:${dbPath}` } },
  });
  return { tempDir, prisma: prismaClient, fs };
});

vi.mock("@/lib/prisma", () => ({
  prisma: hoisted.prisma,
}));

import { PATCH } from "@/app/api/projects/[id]/invoices/[invoiceId]/route";

describe("M1 R4 PATCH /api/projects/[id]/invoices/[invoiceId] — 100% HT Enforcement", () => {
  const prisma = hoisted.prisma;
  const origHarness = process.env.TEST_BOUNDARY_HARNESS;

  afterEach(() => {
    process.env.TEST_BOUNDARY_HARNESS = origHarness;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    hoisted.fs.rmSync(hoisted.tempDir, { recursive: true, force: true });
  });

  it("forces tvaAmount = 0 and amountTtc = amountHt even when non-zero amountTtc is sent in PATCH body", async () => {
    process.env.TEST_BOUNDARY_HARNESS = "1";

    const project = await prisma.project.create({
      data: {
        codeProjet: "326888",
        client: "Client Test",
        nomJeu: "Fortnite",
        isSandbox: true,
      },
    });

    const inv = await prisma.invoice.create({
      data: {
        projectId: project.id,
        originalFilename: "facture_ht.pdf",
        vendorName: "Studio HT",
        invoiceNumber: "1",
        invoiceDate: "2026-11-24",
        amountHt: 1000,
        tvaAmount: 200,
        amountTtc: 1200,
        status: "PENDING_VALIDATION",
      },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/projects/${project.id}/invoices/${inv.id}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          amountHt: 450,
          amountTtc: 540,
        }),
      }
    );

    const res = await PATCH(req, {
      params: Promise.resolve({ id: project.id, invoiceId: inv.id }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      invoice: { amountHt: number; tvaAmount: number; amountTtc: number };
    };
    expect(json.ok).toBe(true);
    expect(json.invoice.amountHt).toBe(450);
    expect(json.invoice.tvaAmount).toBe(0);
    expect(json.invoice.amountTtc).toBe(450);

    const reloaded = await prisma.invoice.findUniqueOrThrow({
      where: { id: inv.id },
    });
    expect(reloaded.tvaAmount).toBe(0);
    expect(reloaded.amountTtc).toBe(450);
  });
});
