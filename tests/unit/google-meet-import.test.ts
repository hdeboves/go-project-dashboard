import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  importGoogleMeetNote,
  matchProjectForMeetTitle,
  parseMeetingTextDeterministically,
  previewGoogleMeetDoc,
  scanGoogleMeetFolder,
} from "@/lib/meetings/google-meet-service";
import type {
  DriveFileRecord,
  DrivePort,
  GoogleWorkspacePort,
} from "@/lib/ports";
import { prisma } from "@/lib/prisma";

function makeFakeGateway(
  createdDocs: Array<{ name: string; parentId: string; mimeType: string }>
): GoogleWorkspacePort {
  const noop = async () => {
    throw new Error("not implemented");
  };

  const drive: DrivePort = {
    getFileMetadata: async (fileId) => {
      if (fileId === "doc_target_shortcut") {
        return {
          id: "doc_target_shortcut",
          name: "Événement Ecotone - Notes de Gemini",
          mimeType: "application/vnd.google-apps.document",
          modifiedTime: "2026-12-03T10:00:00Z",
          webViewLink: "https://docs.google.com/document/d/doc_target_shortcut/edit",
        };
      }
      throw new Error(`unexpected metadata id: ${fileId}`);
    },
    listFiles: async ({ q }) => {
      if (q?.includes("Google Meet")) {
        return {
          files: [
            {
              id: "meet_root_folder",
              name: "Google Meet",
              mimeType: "application/vnd.google-apps.folder",
              modifiedTime: "2026-12-04T12:00:00Z",
            },
          ],
        };
      }
      return { files: [] };
    },
    listChildren: async (parentId): Promise<DriveFileRecord[]> => {
      if (parentId === "meet_root_folder") {
        return [
          {
            id: "sub_sg_annecy",
            name: "Point créa - SG Annecy - 2026/12/03",
            mimeType: "application/vnd.google-apps.folder",
            modifiedTime: "2026-12-03T15:00:00Z",
          },
          {
            id: "sub_ecotone",
            name: "Événement Ecotone - 2026/12/01",
            mimeType: "application/vnd.google-apps.folder",
            modifiedTime: "2026-12-01T11:00:00Z",
          },
        ];
      }
      if (parentId === "sub_sg_annecy") {
        return [
          {
            id: "doc_sg_notes",
            name: "Point créa - SG Annecy - Notes de Gemini",
            mimeType: "application/vnd.google-apps.document",
            modifiedTime: "2026-12-03T15:30:00Z",
            webViewLink: "https://docs.google.com/document/d/doc_sg_notes/edit",
          },
        ];
      }
      if (parentId === "sub_ecotone") {
        return [
          {
            id: "shortcut_ecotone",
            name: "Événement Ecotone - Notes de Gemini",
            mimeType: "application/vnd.google-apps.shortcut",
            modifiedTime: "2026-12-01T11:30:00Z",
            shortcutDetails: {
              targetId: "doc_target_shortcut",
              targetMimeType: "application/vnd.google-apps.document",
            },
          },
        ];
      }
      return [];
    },
    downloadFile: noop,
    exportFile: noop,
    bootstrapSandboxRootFolder: noop,
    createFolder: noop,
    createFile: async (params) => {
      createdDocs.push({
        name: params.name,
        parentId: params.parentId,
        mimeType: params.mimeType,
      });
      return {
        id: "doc_copied_023",
        name: params.name,
        mimeType: params.mimeType,
        webViewLink: "https://docs.google.com/document/d/doc_copied_023/edit",
      };
    },
    updateFile: noop,
    copyFile: noop,
    deleteFile: noop,
    createAnyoneReaderPermission: noop,
    deletePermission: noop,
  };

  return {
    drive,
    docs: {
      createDocument: noop,
      getDocumentSummary: async (docId) => ({
        documentId: docId,
        title: "Point créa - SG Annecy",
        paragraphs: [
          "Participants: Hugo, Paul, Client SG",
          "Résumé",
          "Validation du dispositif bornes photos et Mario Kart à Annecy.",
          "Décisions clés",
          "- Retenir 2 bornes photos + 4 postes Mario Kart",
          "Étapes suivantes",
          "- Hugo : Envoyer le brief Papou avant vendredi",
          "- Paul : Livrer la signalétique à l'imprimeur",
        ],
        previewText: "",
        wordCount: 40,
        revisionId: null,
        webViewLink: `https://docs.google.com/document/d/${docId}/edit`,
      }),
      appendParagraphs: noop,
    },
    sheets: {} as GoogleWorkspacePort["sheets"],
    slides: {} as GoogleWorkspacePort["slides"],
    gmail: {} as GoogleWorkspacePort["gmail"],
    calendar: {} as GoogleWorkspacePort["calendar"],
  };
}

describe("Module 1 — Google Meet CR Scan, Preview & Import", () => {
  let projectId: string;

  beforeAll(async () => {
    const project = await prisma.project.create({
      data: {
        codeProjet: "399701",
        client: "SG Annecy",
        nomJeu: "Activation Stand",
        isSandbox: true,
        driveInternalRootId: "root_399701",
      },
    });
    projectId = project.id;

    await prisma.driveNode.create({
      data: {
        projectId,
        code: "002.3",
        name: "02.3 Comptes Rendus",
        driveFileId: "folder_023_399701",
        isFolder: true,
      },
    });
  });

  afterAll(async () => {
    await prisma.project.deleteMany({ where: { id: projectId } });
  });

  it("matches projects accurately by CP or client name", () => {
    const projects = [
      { id: "p1", codeProjet: "399701", client: "SG Annecy", nomJeu: "Stand" },
      { id: "p2", codeProjet: "326038", client: "MAAF", nomJeu: "Trackmania" },
    ];
    const m1 = matchProjectForMeetTitle("Point créa - SG Annecy", projects);
    expect(m1.projectId).toBe("p1");
    expect(m1.confidence).toBeGreaterThanOrEqual(60);

    const m2 = matchProjectForMeetTitle("Point hebdo CP 326038", projects);
    expect(m2.projectId).toBe("p2");
    expect(m2.confidence).toBe(99);
  });

  it("scans Google Meet folder, resolves shortcuts, previews doc, and imports into 02.3 with tasks", async () => {
    const createdDocs: Array<{ name: string; parentId: string; mimeType: string }> = [];
    const gateway = makeFakeGateway(createdDocs);

    const scan = await scanGoogleMeetFolder({
      prisma,
      drive: gateway.drive,
      projects: [
        {
          id: projectId,
          codeProjet: "399701",
          client: "SG Annecy",
          nomJeu: "Activation Stand",
        },
      ],
    });

    expect(scan.folderFound).toBe(true);
    expect(scan.candidates.length).toBe(2);
    expect(scan.candidates[0].docId).toBe("doc_sg_notes");
    expect(scan.candidates[0].suggestedProjectId).toBe(projectId);
    expect(scan.candidates[1].docId).toBe("doc_target_shortcut");
    expect(scan.candidates[0].alreadyImported).toBe(false);

    // Heuristic preview without Gemini
    const preview = await previewGoogleMeetDoc({
      gateway,
      gemini: null,
      docId: "doc_sg_notes",
    });
    expect(preview.extractor).toBe("heuristic");
    expect(preview.participants).toContain("Hugo");
    expect(preview.keyDecisions.length).toBe(1);
    expect(preview.actionItems.length).toBe(2);
    expect(preview.actionItems[0].owner).toBe("Hugo");

    // Import into project 02.3 + create selected tasks
    const imported = await importGoogleMeetNote({
      prisma,
      gateway,
      projectId,
      actor: "hugo@gamersorigin.com",
      input: {
        docId: "doc_sg_notes",
        title: preview.title,
        participants: preview.participants,
        summary: preview.summary,
        keyDecisions: preview.keyDecisions,
        actionItems: preview.actionItems,
        selectedActionIndexes: [0, 1],
      },
    });

    expect(imported.ingested.savedToDrive).toBe(true);
    expect(imported.createdTasksCount).toBe(2);
    expect(createdDocs.length).toBe(1);
    expect(createdDocs[0].parentId).toBe("folder_023_399701");

    // Re-scanning marks it as alreadyImported
    const rescan = await scanGoogleMeetFolder({
      prisma,
      drive: gateway.drive,
      projects: [
        {
          id: projectId,
          codeProjet: "399701",
          client: "SG Annecy",
          nomJeu: "Activation Stand",
        },
      ],
    });
    const sgCandidate = rescan.candidates.find((c) => c.docId === "doc_sg_notes");
    expect(sgCandidate?.alreadyImported).toBe(true);
  });

  it("parses French/English meeting notes deterministically", () => {
    const res = parseMeetingTextDeterministically(
      "Point interne",
      "Participants: Hugo, Paul\nRésumé\nRevue hebdo.\nDécisions\n- Valider le devis\nActions\n- Paul : Appeler le traiteur"
    );
    expect(res.participants).toEqual(["Hugo", "Paul"]);
    expect(res.keyDecisions).toEqual(["Valider le devis"]);
    expect(res.actionItems[0]).toEqual({
      text: "Appeler le traiteur",
      owner: "Paul",
      dueDate: null,
    });
  });
});
