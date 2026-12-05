import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import type { GoogleWorkspacePort } from "@/lib/ports";
import {
  importVendorsFromDrive,
  parseInfluenceSheetRows,
  parsePrestasSheetRows,
} from "@/lib/vendors/drive-import";
import {
  createDirectoryVendor,
  recordVendorVigilance,
  updateDirectoryVendor,
} from "@/lib/vendors/vendor-service";

describe("Module 2 — Hub Annuaire & Coffre URSSAF", () => {
  const createdNames = [
    "TestVysenaUnit",
    "TestMichouUnit",
    "TestNatooUnit",
    "TestManualPresta",
  ];

  afterAll(async () => {
    await prisma.vendor.deleteMany({
      where: { name: { in: createdNames } },
    });
  });

  it("parses Annuaire prestataires and LISTING INFLUENCE rows cleanly", () => {
    const prestas = parsePrestasSheetRows([
      ["LISTE DES PRESTATAIRES DE GO"],
      ["NOM", "PRESTATIONS", "MAIL", "DISCORD", "TELEPHONE", "TARIFS", "EXEMPLE DE PROJETS CHEZ GO", "INTERLOCUTEUR PRIVILEGIÉ"],
      ["TestVysenaUnit", "Mapping Fortnite", "crazz@warlegend.gg", "Crazz#0001", "", "20K-100K", "La Mêlée, CE", "Hugo"],
    ]);
    expect(prestas).toHaveLength(1);
    expect(prestas[0].contactType).toBe("UEFN");
    expect(prestas[0].pastProjects).toEqual(["La Mêlée", "CE"]);

    const influs = parseInfluenceSheetRows([
      ["", "TALENT", "AGENCE", "CONTACT", "MAIL / TELEPHONE", "NOTE RELATION"],
      ["", "TestMichouUnit", "Michoucorp", "Ugo", "ugo@michou.fr / +33 6 12 15 18 08", "⭐⭐⭐⭐⭐"],
    ]);
    expect(influs).toHaveLength(1);
    expect(influs[0].contactType).toBe("INFLUENCE");
    expect(influs[0].rating).toBe(5);
    expect(influs[0].email).toBe("ugo@michou.fr");
    expect(influs[0].phone).toContain("+33 6 12");
  });

  it("imports Drive Sheets + links Global Media Kits without overwriting existing URSSAF attestations", async () => {
    // Pre-seed URSSAF attestation for TestVysenaUnit
    await recordVendorVigilance(prisma, {
      vendorName: "TestVysenaUnit",
      driveFileId: "urssaf_file_keep_me",
      filename: "URSSAF_TestVysenaUnit.pdf",
    });

    const fakeGateway = {
      drive: {
        listFiles: async ({ q }: { q?: string }) => {
          if (q?.includes("Annuaire des prestataires")) {
            return {
              files: [
                {
                  id: "sheet_prestas",
                  name: "Annuaire des prestataires validés",
                  mimeType: "application/vnd.google-apps.spreadsheet",
                },
              ],
            };
          }
          if (q?.includes("LISTING INFLUENCE")) {
            return {
              files: [
                {
                  id: "sheet_influ",
                  name: "LISTING INFLUENCE",
                  mimeType: "application/vnd.google-apps.spreadsheet",
                },
              ],
            };
          }
          if (q?.includes("GLOBAL MEDIA KITS")) {
            return {
              files: [
                {
                  id: "folder_mk",
                  name: "2. GLOBAL MEDIA KITS",
                  mimeType: "application/vnd.google-apps.folder",
                },
              ],
            };
          }
          return { files: [] };
        },
        listChildren: async (parentId: string) => {
          if (parentId === "folder_mk") {
            return [
              {
                id: "mk_michou_id",
                name: "TESTMICHOUUNIT",
                mimeType: "application/vnd.google-apps.folder",
                webViewLink: "https://drive.google.com/drive/folders/mk_michou_id",
              },
              {
                id: "mk_natoo_id",
                name: "TestNatooUnit",
                mimeType: "application/vnd.google-apps.folder",
                webViewLink: "https://drive.google.com/drive/folders/mk_natoo_id",
              },
            ];
          }
          return [];
        },
      },
      sheets: {
        getSpreadsheet: async () => ({
          sheets: [{ properties: { title: "Feuille 1" } }],
        }),
        getValues: async ({ spreadsheetId }: { spreadsheetId: string }) => {
          if (spreadsheetId === "sheet_prestas") {
            return [
              ["NOM", "PRESTATIONS", "MAIL", "DISCORD", "TELEPHONE", "TARIFS", "EXEMPLE DE PROJETS", "INTERLOCUTEUR"],
              ["TestVysenaUnit", "Mapping Fortnite", "crazz@warlegend.gg", "Crazz#0001", "", "20K-100K", "La Mêlée", "Hugo"],
            ];
          }
          if (spreadsheetId === "sheet_influ") {
            return [
              ["", "TALENT", "AGENCE", "CONTACT", "MAIL / TELEPHONE", "NOTE RELATION"],
              ["", "TestMichouUnit", "Michoucorp", "Ugo", "ugo@michou.fr", "⭐⭐⭐⭐⭐"],
            ];
          }
          return [];
        },
      },
    } as unknown as GoogleWorkspacePort;

    const result = await importVendorsFromDrive({
      prisma,
      gateway: fakeGateway,
      actor: "hugo@gamersorigin.com",
    });

    expect(result.mediaKitsLinked).toBe(2);
    expect(result.sourcesFound.length).toBeGreaterThanOrEqual(3);

    // URSSAF preserved on existing vendor!
    const vysena = await prisma.vendor.findFirst({
      where: { name: "TestVysenaUnit" },
    });
    expect(vysena?.vigilanceDriveFileId).toBe("urssaf_file_keep_me");
    expect(vysena?.contactType).toBe("UEFN");
    expect(vysena?.rateRange).toBe("20K-100K");

    // Media kit linked on TestMichouUnit
    const michou = await prisma.vendor.findFirst({
      where: { name: "TestMichouUnit" },
    });
    expect(michou?.mediaKitDriveId).toBe("mk_michou_id");
    expect(michou?.rating).toBe(5);
  });

  it("supports manual directory creation and update", async () => {
    const created = await createDirectoryVendor(
      prisma,
      {
        name: "TestManualPresta",
        contactType: "PRESTA",
        specialty: "Montage vidéo",
        rateRange: "600 €/j",
        rating: 4,
      },
      "hugo@gamersorigin.com"
    );
    expect(created.contactType).toBe("PRESTA");
    expect(created.rating).toBe(4);

    const updated = await updateDirectoryVendor(
      prisma,
      created.id,
      { rating: 5, notes: "Top qualité" },
      "hugo@gamersorigin.com"
    );
    expect(updated.rating).toBe(5);
    expect(updated.notes).toBe("Top qualité");
  });
});
