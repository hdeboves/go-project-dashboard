import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APRES_VENTE_FOLDER_ID,
  PROD_IMMUTABLE_IDS,
  PROTECTED_CONTAINER_IDS,
  SandboxViolationError,
  TEMPLATES_FOLDER_ID,
} from "@/lib/google/sandbox-guard";
import { createRetroTask } from "@/lib/retroplanning/retro-service";
import {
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

import { POST as postProject } from "@/app/api/projects/route";
import { POST as postCalendar } from "@/app/api/projects/[id]/calendar/route";
import { POST as postSyncCascades } from "@/app/api/projects/[id]/calendar/sync-cascades/route";

describe("R4.2 — PROD Immutability, Sandbox Ancestry Guard & Calendar 'primary' Block", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    harness.teardown();
  });

  it("blocks writes, updates, moves, and deletes on every PROD_IMMUTABLE_IDS and PROTECTED_CONTAINER_IDS and logs SANDBOX_VIOLATION_BLOCKED", async () => {
    const project = await harness.prisma.project.create({
      data: {
        codeProjet: "326092",
        client: "Sandbox Probe",
        nomJeu: "Fortnite",
        isSandbox: true,
      },
    });
    const root = await harness.google.drive.bootstrapSandboxRootFolder({
      parentId: APRES_VENTE_FOLDER_ID,
      name: "[PILOTE - 326092] Sandbox Probe - Fortnite",
    });

    for (const prodId of PROD_IMMUTABLE_IDS) {
      await expect(
        harness.google.drive.updateFile({ fileId: prodId, name: "HACKED" })
      ).rejects.toThrow(SandboxViolationError);
      await expect(
        harness.google.drive.deleteFile(prodId)
      ).rejects.toThrow(SandboxViolationError);
      await expect(
        harness.google.drive.createFile({
          name: "intrusion.pdf",
          parentId: prodId,
          mimeType: "application/pdf",
          body: Buffer.from("intrusion"),
        })
      ).rejects.toThrow(SandboxViolationError);
      await expect(
        harness.google.drive.copyFile({
          sourceFileId: root.id,
          destinationParentId: prodId,
          name: "copy-into-prod",
        })
      ).rejects.toThrow(SandboxViolationError);
    }

    for (const containerId of PROTECTED_CONTAINER_IDS) {
      await expect(
        harness.google.drive.createFile({
          name: "root_intrusion.txt",
          parentId: containerId,
          mimeType: "text/plain",
          body: "bad",
        })
      ).rejects.toThrow(SandboxViolationError);
      await expect(
        harness.google.drive.deleteFile(containerId)
      ).rejects.toThrow(SandboxViolationError);
    }

    const logs = await harness.prisma.auditLog.findMany({
      where: { action: "SANDBOX_VIOLATION_BLOCKED" },
    });
    expect(logs.length).toBeGreaterThanOrEqual(PROD_IMMUTABLE_IDS.size * 4);
    expect(project.id).toBeTruthy();
  });

  it("allows read-only copyFile FROM PROD template INTO an authorized [PILOTE] sandbox folder", async () => {
    const root = await harness.google.drive.bootstrapSandboxRootFolder({
      parentId: APRES_VENTE_FOLDER_ID,
      name: "[PILOTE - 326093] Copy Test - Fortnite",
    });

    const copied = await harness.google.drive.copyFile({
      sourceFileId: "1QUSOShHJmAlch3kP5F0RIf5txwyQ7Y6wf20A0jgCtMw",
      destinationParentId: root.id,
      name: "[PILOTE 326093] Budget Copie",
    });

    expect(copied.id).toBeTruthy();
    expect(copied.parents).toEqual([root.id]);
    expect(TEMPLATES_FOLDER_ID).toBe("1b_c-pS0XiAWyP6AdgZdfvqZLvipNP5g3");
  });

  it("fails closed with 403 SANDBOX_VIOLATION on >15 hops ancestry and cyclic parent chains", async () => {
    const root = await harness.google.drive.bootstrapSandboxRootFolder({
      parentId: APRES_VENTE_FOLDER_ID,
      name: "[PILOTE - 326094] Depth Test - Fortnite",
    });

    // Build a 17-hop chain below sandbox root (> 15 maxDepth)
    let parentId = root.id;
    for (let i = 1; i <= 17; i++) {
      const id = `deep_node_${i}`;
      harness.google.drive.files.set(id, {
        id,
        name: `Level_${i}`,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      });
      parentId = id;
    }

    await expect(
      harness.google.drive.createFile({
        name: "too_deep.txt",
        parentId: "deep_node_17",
        mimeType: "text/plain",
        body: "nope",
      })
    ).rejects.toThrow(SandboxViolationError);

    // Cyclic parents: cycle_a <-> cycle_b
    harness.google.drive.files.set("cycle_a", {
      id: "cycle_a",
      name: "Cycle A",
      mimeType: "application/vnd.google-apps.folder",
      parents: ["cycle_b"],
    });
    harness.google.drive.files.set("cycle_b", {
      id: "cycle_b",
      name: "Cycle B",
      mimeType: "application/vnd.google-apps.folder",
      parents: ["cycle_a"],
    });

    await expect(
      harness.google.drive.createFolder({
        name: "inside_cycle",
        parentId: "cycle_a",
      })
    ).rejects.toThrow(SandboxViolationError);
  });

  it("blocks creating a non-sandbox project with provisionDrive: true in sandbox mode (403 SANDBOX_VIOLATION)", async () => {
    const res = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326095",
        client: "Prod Attempt",
        nomJeu: "Fortnite",
        isSandbox: false,
        provisionDrive: true,
      })
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("SANDBOX_VIOLATION");

    const orphan = await harness.prisma.project.findFirst({
      where: { codeProjet: "326095" },
    });
    expect(orphan).toBeNull();
  });

  it("blocks 'primary', 'PRIMARY', unregistered IDs, and dual-field smuggling in /calendar and /calendar/sync-cascades with 403 + AuditLog", async () => {
    const project = await harness.prisma.project.create({
      data: {
        codeProjet: "326096",
        client: "Cal Guard",
        nomJeu: "Fortnite",
        isSandbox: true,
      },
    });

    const provRes = await postCalendar(
      jsonRequest(`http://localhost/api/projects/${project.id}/calendar`, "POST", {}),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(provRes.status).toBe(201);
    const { calendarId: validCalId } = (await provRes.json()) as {
      calendarId: string;
    };

    const { task: milestone } = await createRetroTask(harness.prisma, project.id, {
      phase: "Lancement",
      etape: "Influence",
      tache: "Jalon Influence",
      startDate: "2027-02-10",
      endDate: "2027-02-10",
      isMilestone: true,
      milestoneType: "INFLUENCE",
    });

    const payloads = [
      {
        url: `http://localhost/api/projects/${project.id}/calendar`,
        handler: postCalendar,
        body: { calendarId: "primary" },
      },
      {
        url: `http://localhost/api/projects/${project.id}/calendar`,
        handler: postCalendar,
        body: { calendarId: "PRIMARY" },
      },
      {
        url: `http://localhost/api/projects/${project.id}/calendar`,
        handler: postCalendar,
        body: { calendarId: validCalId, targetCalendarId: "primary" },
      },
      {
        url: `http://localhost/api/projects/${project.id}/calendar`,
        handler: postCalendar,
        body: { calendarId: "unregistered_cal_xyz" },
      },
      {
        url: `http://localhost/api/projects/${project.id}/calendar/sync-cascades`,
        handler: postSyncCascades,
        body: { retroTaskId: milestone.id, calendarId: "primary" },
      },
      {
        url: `http://localhost/api/projects/${project.id}/calendar/sync-cascades`,
        handler: postSyncCascades,
        body: { retroTaskId: milestone.id, targetCalendarId: "PRIMARY" },
      },
      {
        url: `http://localhost/api/projects/${project.id}/calendar/sync-cascades`,
        handler: postSyncCascades,
        body: {
          retroTaskId: milestone.id,
          calendarId: validCalId,
          targetCalendarId: "primary",
        },
      },
    ];

    for (const p of payloads) {
      const res = await p.handler(
        jsonRequest(p.url, "POST", p.body),
        { params: Promise.resolve({ id: project.id }) }
      );
      expect(res.status).toBe(403);
      const json = (await res.json()) as { code?: string };
      expect(json.code).toBe("SANDBOX_VIOLATION");
    }

    expect(harness.google.calendarLog.insertCalls.length).toBe(0);
    const logs = await harness.prisma.auditLog.findMany({
      where: { projectId: project.id, action: "SANDBOX_VIOLATION_BLOCKED" },
    });
    expect(logs.length).toBeGreaterThanOrEqual(payloads.length);
  });
});
