import { describe, expect, it, vi } from "vitest";
import {
  CRISTALINE_PROJECT_PRESET,
  PILOT_SANDBOX_CONFIG,
  buildProjectFilePrefix,
  buildRootNames,
  provisionProjectTemplateCopies,
} from "@/lib/drive/tree-service";
import {
  APRES_VENTE_FOLDER_ID,
  assertSandboxBootstrapCreateAllowed,
} from "@/lib/google/sandbox-guard";
import { assertNoCpConflict, CpConflictError } from "@/lib/isolation/cp-guard";
import type { DriveFileRecord, DrivePort } from "@/lib/ports";

describe("Cristaline (326018) project provisioning & CP isolation", () => {
  it("exposes the canonical Cristaline 326018 preset and valid sandbox root folder names", async () => {
    expect(CRISTALINE_PROJECT_PRESET).toEqual({
      codeProjet: "326018",
      client: "Cristaline",
      nomJeu: "Gaming",
      category: "JEU",
    });

    const sandboxRoots = buildRootNames({
      ...CRISTALINE_PROJECT_PRESET,
      isSandbox: true,
    });
    expect(sandboxRoots.internalRootName).toBe(
      "[PILOTE - 326018] Cristaline - Gaming"
    );
    expect(sandboxRoots.externalRootName).toBe(
      "[EXT - PILOTE 326018] Cristaline - Gaming"
    );

    await expect(
      assertSandboxBootstrapCreateAllowed({
        parentId: APRES_VENTE_FOLDER_ID,
        folderName: sandboxRoots.internalRootName,
      })
    ).resolves.toBeUndefined();

    await expect(
      assertSandboxBootstrapCreateAllowed({
        parentId: APRES_VENTE_FOLDER_ID,
        folderName: sandboxRoots.externalRootName,
      })
    ).resolves.toBeUndefined();

    const prodRoots = buildRootNames({
      ...CRISTALINE_PROJECT_PRESET,
      isSandbox: false,
    });
    expect(prodRoots.internalRootName).toBe("[326018] Cristaline - Gaming");
    expect(prodRoots.externalRootName).toBe(
      "[EXT - 326018] Cristaline - Gaming"
    );

    expect(
      buildProjectFilePrefix({ codeProjet: "326018", isSandbox: true })
    ).toBe("[PILOTE 326018]");
    expect(
      buildProjectFilePrefix({ codeProjet: "326018", isSandbox: false })
    ).toBe("[326018]");
  });

  it("strictly isolates CP 326018 (Cristaline) from CP 326027 (Caisse d'Épargne)", () => {
    expect(() =>
      assertNoCpConflict("326018", "326018", "1 - Facture_326018_Studio.pdf")
    ).not.toThrow();

    expect(() =>
      assertNoCpConflict(
        "326018",
        "326027",
        "1 - Facture_326027_CaisseEpargne.pdf"
      )
    ).toThrow(CpConflictError);

    expect(() =>
      assertNoCpConflict("326027", "326018", "Devis_Cristaline_326018.pdf")
    ).toThrow(CpConflictError);
  });

  it("provisions Reporting Sheet, Weekly Slides, and Reporting Slides copies for Cristaline (326018) idempotently", async () => {
    const projectState: Record<string, unknown> = {
      id: "proj-cristaline",
      codeProjet: "326018",
      client: "Cristaline",
      nomJeu: "Gaming",
      isSandbox: true,
      reportingSheetId: null,
      weeklyTemplateSlidesId: null,
      reportingTemplateSlidesId: null,
    };

    const folderNodes: Record<
      string,
      { id: string; code: string; driveFileId: string }
    > = {
      "006.2": { id: "node-006-2", code: "006.2", driveFileId: "drv-006-2" },
      "003.2": { id: "node-003-2", code: "003.2", driveFileId: "drv-003-2" },
      "006.3": { id: "node-006-3", code: "006.3", driveFileId: "drv-006-3" },
    };

    const createdNodes = new Map<string, Record<string, unknown>>();
    const copiedFiles: Array<{
      sourceFileId: string;
      destinationParentId: string;
      name: string;
      id: string;
    }> = [];

    const prismaMock = {
      project: {
        findUnique: vi.fn(async () => ({ ...projectState })),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(projectState, data);
          return { ...projectState };
        }),
      },
      driveNode: {
        findFirst: vi.fn(
          async ({ where }: { where: { code: string } }) =>
            folderNodes[where.code] ?? createdNodes.get(where.code) ?? null
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const rec = { id: `node-${data.code}`, ...data };
          createdNodes.set(String(data.code), rec);
          return rec;
        }),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const rec = { id: `node-${data.code}`, ...data };
          createdNodes.set(String(data.code), rec);
          return rec;
        }),
      },
      syncStatus: {
        upsert: vi.fn(async () => ({})),
      },
    };

    const driveMock = {
      listChildren: vi.fn(async () => [] as DriveFileRecord[]),
      copyFile: vi.fn(
        async (params: {
          sourceFileId: string;
          destinationParentId: string;
          name: string;
        }): Promise<DriveFileRecord> => {
          const id = `copied-${copiedFiles.length + 1}`;
          copiedFiles.push({ ...params, id });
          return {
            id,
            name: params.name,
            mimeType: "application/vnd.google-apps.file",
          };
        }
      ),
    } as unknown as DrivePort;

    const first = await provisionProjectTemplateCopies(
      prismaMock as never,
      driveMock,
      "proj-cristaline"
    );

    expect(first.warnings).toEqual([]);
    expect(copiedFiles).toHaveLength(3);
    expect(copiedFiles.map((c) => c.name).sort()).toEqual([
      "[PILOTE 326018] Reporting - Cristaline",
      "[PILOTE 326018] Reporting Cristaline - Gaming",
      "[PILOTE 326018] Template Weekly - Cristaline",
    ]);
    expect(copiedFiles.map((c) => c.sourceFileId).sort()).toEqual(
      [
        PILOT_SANDBOX_CONFIG.prodTemplates.reportingSheetId,
        PILOT_SANDBOX_CONFIG.prodTemplates.weeklyTemplateSlidesId,
        PILOT_SANDBOX_CONFIG.prodTemplates.reportingTemplateSlidesId,
      ].sort()
    );
    expect(first.reportingSheetId).toBeTruthy();
    expect(first.weeklyTemplateSlidesId).toBeTruthy();
    expect(first.reportingTemplateSlidesId).toBeTruthy();

    // Second run must be idempotent (no duplicate copies)
    const second = await provisionProjectTemplateCopies(
      prismaMock as never,
      driveMock,
      "proj-cristaline"
    );
    expect(second.warnings).toEqual([]);
    expect(copiedFiles).toHaveLength(3);
  });
});
