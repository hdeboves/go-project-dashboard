import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SyncMode,
  ValidationStatus,
  assertExtSyncAllowed,
  getSyncPolicy,
} from "@/lib/drive/sync-policy";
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
import { GET as getDrive, POST as postDrive } from "@/app/api/projects/[id]/drive/route";
import { PATCH as patchDriveNode } from "@/app/api/projects/[id]/drive/nodes/[nodeId]/route";
import { POST as postSyncExt } from "@/app/api/projects/[id]/drive/sync-ext/route";
import { POST as postExportOnce } from "@/app/api/projects/[id]/retroplanning/export-once/route";
import { POST as postExportSheet } from "@/app/api/projects/[id]/retroplanning/export-sheet/route";

describe("R4.1 — Retroplanning 002.1 / 02.1 Never Continuously Synced to [EXT]", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    harness.teardown();
  });

  async function seedProjectWithDrive() {
    const createRes = await postProject(
      jsonRequest("http://localhost/api/projects", "POST", {
        codeProjet: "326091",
        client: "R4 Drive Lock",
        nomJeu: "Fortnite",
        isSandbox: true,
        provisionDrive: false,
      })
    );
    expect(createRes.status).toBe(201);
    const { project } = (await createRes.json()) as { project: { id: string } };

    const driveRes = await postDrive(
      jsonRequest(`http://localhost/api/projects/${project.id}/drive`, "POST"),
      { params: Promise.resolve({ id: project.id }) }
    );
    expect(driveRes.status).toBe(200);
    return project.id;
  }

  it("enforces NO_PERMANENT_EXT_SYNC policy for 002.1 and all 002.1.* descendants", () => {
    expect(getSyncPolicy("002.1").syncMode).toBe(SyncMode.NO_PERMANENT_EXT_SYNC);
    expect(getSyncPolicy("002.1.sheet").syncMode).toBe(SyncMode.NO_PERMANENT_EXT_SYNC);
    expect(getSyncPolicy("002.1.sheet").allowPermanentExtSync).toBe(false);
    expect(() => assertExtSyncAllowed("002.1")).toThrowError(
      /RETROPLANNING|Synchronisation permanente/i
    );
    expect(() => assertExtSyncAllowed("002.1.sheet")).toThrowError(
      /RETROPLANNING|Synchronisation permanente/i
    );
  });

  it("rejects PATCH /drive/nodes/[002.1] with allowPermanentExtSync: true (403 RETROPLANNING_PERMANENT_EXT_SYNC_FORBIDDEN)", async () => {
    const projectId = await seedProjectWithDrive();
    const node0021 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId, code: "002.1" },
    });

    const res = await patchDriveNode(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/drive/nodes/${node0021.id}`,
        "PATCH",
        {
          validationStatus: ValidationStatus.VALIDE_CLIENT,
          allowPermanentExtSync: true,
        }
      ),
      { params: Promise.resolve({ id: projectId, nodeId: node0021.id }) }
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("RETROPLANNING_PERMANENT_EXT_SYNC_FORBIDDEN");

    const syncStatus = await harness.prisma.syncStatus.findUnique({
      where: { driveNodeId: node0021.id },
    });
    expect(syncStatus?.allowPermanentExtSync).toBe(false);
  });

  it("rejects POST /drive/sync-ext targeting 002.1 or 002.1.sheet with 403 and skips 002.1 during global sync", async () => {
    const projectId = await seedProjectWithDrive();

    // Export Google Sheet into 002.1 so 002.1.sheet exists as a file node
    const sheetRes = await postExportSheet(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/retroplanning/export-sheet`,
        "POST"
      ),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(sheetRes.status).toBe(200);

    const node0021 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId, code: "002.1" },
    });
    const node0021Sheet = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId, code: "002.1.sheet" },
    });

    // Direct sync-ext targeting 002.1 folder -> 403
    const directFolderRes = await postSyncExt(
      jsonRequest(`http://localhost/api/projects/${projectId}/drive/sync-ext`, "POST", {
        nodeIds: [node0021.id],
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(directFolderRes.status).toBe(403);
    expect(((await directFolderRes.json()) as { code?: string }).code).toBe(
      "RETROPLANNING_PERMANENT_EXT_SYNC_FORBIDDEN"
    );

    // Direct sync-ext targeting 002.1.sheet -> 403
    const directSheetRes = await postSyncExt(
      jsonRequest(`http://localhost/api/projects/${projectId}/drive/sync-ext`, "POST", {
        nodeIds: [node0021Sheet.id],
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(directSheetRes.status).toBe(403);
    expect(((await directSheetRes.json()) as { code?: string }).code).toBe(
      "RETROPLANNING_PERMANENT_EXT_SYNC_FORBIDDEN"
    );

    // Seed a syncable file in 004.4 (kit com) validated for client, plus tamper SyncStatus on 002.1.sheet to test defense-in-depth
    const folder0044 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId, code: "004.4" },
    });
    const assetFile = await harness.google.drive.createFile({
      name: "KitCom_Banner.png",
      parentId: folder0044.driveFileId!,
      mimeType: "image/png",
      body: Buffer.from("png-bytes"),
    });
    const assetNode = await harness.prisma.driveNode.create({
      data: {
        projectId,
        code: "004.4.kit_banner",
        name: "KitCom_Banner.png",
        driveFileId: assetFile.id,
        parentNodeId: folder0044.id,
        isFolder: false,
        mimeType: "image/png",
        isExtEligible: true,
      },
    });
    await harness.prisma.syncStatus.create({
      data: {
        projectId,
        driveNodeId: assetNode.id,
        validationStatus: ValidationStatus.VALIDE_CLIENT,
        allowPermanentExtSync: true,
      },
    });

    // Global sync succeeds for 004.4 while unconditionally skipping 002.1 & 002.1.sheet
    const globalRes = await postSyncExt(
      jsonRequest(`http://localhost/api/projects/${projectId}/drive/sync-ext`, "POST", {}),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(globalRes.status).toBe(200);
    const globalBody = (await globalRes.json()) as {
      syncedCount: number;
      syncedNodes: Array<{ code: string }>;
    };
    expect(globalBody.syncedNodes.map((n) => n.code)).toEqual(["004.4.kit_banner"]);

    const refreshed0021Sheet = await harness.prisma.driveNode.findUniqueOrThrow({
      where: { id: node0021Sheet.id },
    });
    expect(refreshed0021Sheet.extMirrorFileId).toBeNull();
  });

  it("rejects INTERNAL_ONLY nodes (001.3) on permanent sync with 403 INTERNAL_ONLY_EXT_SYNC_FORBIDDEN", async () => {
    const projectId = await seedProjectWithDrive();
    const node0013 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId, code: "001.3" },
    });

    const patchRes = await patchDriveNode(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/drive/nodes/${node0013.id}`,
        "PATCH",
        { allowPermanentExtSync: true }
      ),
      { params: Promise.resolve({ id: projectId, nodeId: node0013.id }) }
    );
    expect(patchRes.status).toBe(403);
    expect(((await patchRes.json()) as { code?: string }).code).toBe(
      "INTERNAL_ONLY_EXT_SYNC_FORBIDDEN"
    );
  });

  it("requires explicitManualExportConfirm: true for export-once and keeps 002.1 allowPermanentExtSync: false", async () => {
    const projectId = await seedProjectWithDrive();

    await postExportSheet(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/retroplanning/export-sheet`,
        "POST"
      ),
      { params: Promise.resolve({ id: projectId }) }
    );

    // Without confirmation -> 400 MANUAL_EXPORT_CONFIRM_REQUIRED
    const unconfirmedRes = await postExportOnce(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/retroplanning/export-once`,
        "POST",
        { explicitManualExportConfirm: false }
      ),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(unconfirmedRes.status).toBe(400);
    expect(((await unconfirmedRes.json()) as { code?: string }).code).toBe(
      "MANUAL_EXPORT_CONFIRM_REQUIRED"
    );

    // With explicit confirmation -> creates one-off PDF in EXT.01 while 002.1 remains locked
    const confirmedRes = await postExportOnce(
      jsonRequest(
        `http://localhost/api/projects/${projectId}/retroplanning/export-once`,
        "POST",
        { explicitManualExportConfirm: true }
      ),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(confirmedRes.status).toBe(200);
    const confirmedBody = (await confirmedRes.json()) as {
      exportedFileId: string;
      exportedFileName: string;
      destinationFolderId: string;
    };
    expect(confirmedBody.exportedFileName).toMatch(/Export_Ponctuel_Retroplanning\.pdf$/);

    const ext01 = await harness.prisma.driveNode.findFirstOrThrow({
      where: { projectId, code: "EXT.01" },
    });
    expect(confirmedBody.destinationFolderId).toBe(ext01.driveFileId);

    const driveRes = await getDrive(
      jsonRequest(`http://localhost/api/projects/${projectId}/drive`, "GET"),
      { params: Promise.resolve({ id: projectId }) }
    );
    const driveJson = (await driveRes.json()) as {
      nodes: Array<{
        code: string;
        isRetroplanningLocked: boolean;
        syncStatus: { allowPermanentExtSync: boolean } | null;
      }>;
    };
    const retroNodes = driveJson.nodes.filter((n) => n.code.startsWith("002.1"));
    expect(retroNodes.length).toBeGreaterThanOrEqual(2);
    for (const n of retroNodes) {
      expect(n.isRetroplanningLocked).toBe(true);
      expect(n.syncStatus?.allowPermanentExtSync).toBe(false);
    }
  });
});
