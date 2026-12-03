import { describe, expect, it } from "vitest";
import {
  DEFAULT_TASK_CREATION_SETTINGS,
  EMPTY_TASK_DETAILS,
  computeDueDateFromOffset,
  inferTaskLinkKind,
  normalizeTaskLinkUrl,
  parseTaskDetails,
  serializeTaskDetails,
} from "@/lib/retroplanning/task-details";
import {
  createRetroTask,
  getRetroplanningOverview,
} from "@/lib/retroplanning/retro-service";
import { createInMemoryPrisma } from "../integration/helpers/in-memory-prisma";

describe("task-details helpers", () => {
  it("parses and serializes rich task details safely", () => {
    const serialized = serializeTaskDetails({
      description: "Brief validé par le client\nCf. lien Drive",
      priority: "URGENT",
      labels: ["Client", "Validation"],
      links: [
        {
          id: "l1",
          kind: "DRIVE",
          label: "Deck V2",
          url: "https://docs.google.com/presentation/d/abc",
        },
        {
          id: "l2",
          kind: "EMAIL",
          label: "Mail retour client",
          url: "https://mail.google.com/mail/u/0/#inbox/123",
        },
      ],
      checklist: [
        { id: "c1", text: "Vérifier export", done: true },
        { id: "c2", text: "Envoyer au client", done: false },
      ],
    });

    const parsed = parseTaskDetails(serialized);
    expect(parsed.priority).toBe("URGENT");
    expect(parsed.labels).toEqual(["Client", "Validation"]);
    expect(parsed.links).toHaveLength(2);
    expect(parsed.links[0]?.kind).toBe("DRIVE");
    expect(parsed.links[1]?.kind).toBe("EMAIL");
    expect(parsed.checklist).toHaveLength(2);
    expect(parsed.checklist[0]?.done).toBe(true);
  });

  it("falls back to empty details on null or malformed JSON", () => {
    expect(parseTaskDetails(null)).toEqual(EMPTY_TASK_DETAILS);
    expect(parseTaskDetails("")).toEqual(EMPTY_TASK_DETAILS);
    expect(parseTaskDetails("{not-valid")).toEqual(EMPTY_TASK_DETAILS);
  });

  it("infers link kind for Drive, Email, and generic URLs", () => {
    expect(inferTaskLinkKind("https://drive.google.com/file/d/xyz")).toBe("DRIVE");
    expect(inferTaskLinkKind("https://docs.google.com/document/d/xyz")).toBe("DRIVE");
    expect(inferTaskLinkKind("https://www.figma.com/file/abc")).toBe("DRIVE");
    expect(inferTaskLinkKind("https://mail.google.com/mail/u/0/#inbox/42")).toBe("EMAIL");
    expect(inferTaskLinkKind("mailto:client@example.com")).toBe("EMAIL");
    expect(inferTaskLinkKind("https://example.com/specs")).toBe("URL");
  });

  it("normalizes URLs and emails cleanly", () => {
    expect(normalizeTaskLinkUrl("docs.google.com/123", "DRIVE")).toBe(
      "https://docs.google.com/123"
    );
    expect(normalizeTaskLinkUrl("client@brand.fr", "EMAIL")).toBe(
      "mailto:client@brand.fr"
    );
    expect(normalizeTaskLinkUrl("https://mail.google.com/abc", "EMAIL")).toBe(
      "https://mail.google.com/abc"
    );
  });

  it("computes due dates from TaskCreationSettings offsets", () => {
    expect(computeDueDateFromOffset("2026-12-03", "NONE")).toBe("");
    expect(computeDueDateFromOffset("2026-12-03", "TODAY")).toBe("2026-12-03");
    expect(computeDueDateFromOffset("2026-12-03", "TOMORROW")).toBe("2026-12-04");
    expect(computeDueDateFromOffset("2026-12-03", "PLUS_3D")).toBe("2026-12-06");
    expect(computeDueDateFromOffset("2026-12-03", "PLUS_7D")).toBe("2026-12-10");
  });

  it("defaults creation settings to TOP insertion in A_FAIRE", () => {
    expect(DEFAULT_TASK_CREATION_SETTINGS.insertPosition).toBe("TOP");
    expect(DEFAULT_TASK_CREATION_SETTINGS.defaultStatus).toBe("A_FAIRE");
  });
});

describe("createRetroTask top-of-list ordering & detailsJson", () => {
  it("inserts new tasks at the very top of À faire by default and respects BOTTOM option", async () => {
    const prisma = createInMemoryPrisma();
    const project = await prisma.project.create({
      data: {
        codeProjet: "CP999",
        client: "TestBrand",
        nomJeu: "TestMap",
      },
    });

    await createRetroTask(prisma, project.id, {
      phase: "Phase 1",
      etape: "Général",
      tache: "Ancienne tâche",
      status: "A_FAIRE",
    });

    const detailsJson = serializeTaskDetails({
      description: "Lien vers doc de cadrage",
      priority: "HIGH",
      labels: ["Client"],
      links: [
        {
          id: "doc-1",
          kind: "DRIVE",
          label: "Cadrage",
          url: "https://docs.google.com/document/d/1",
        },
      ],
      checklist: [{ id: "ck-1", text: "Valider", done: false }],
    });

    const topCreated = await createRetroTask(prisma, project.id, {
      phase: "Phase 1",
      etape: "Général",
      tache: "Nouvelle tâche prioritaire",
      status: "A_FAIRE",
      detailsJson,
      insertPosition: "TOP",
    });

    const bottomCreated = await createRetroTask(prisma, project.id, {
      phase: "Phase 1",
      etape: "Général",
      tache: "Tâche en bas",
      status: "A_FAIRE",
      insertPosition: "BOTTOM",
    });

    const overview = await getRetroplanningOverview(prisma, project.id);
    expect(overview.tasks.map((t) => t.tache)).toEqual([
      "Nouvelle tâche prioritaire",
      "Ancienne tâche",
      "Tâche en bas",
    ]);
    expect(topCreated.task.detailsJson).toBe(detailsJson);
    expect(bottomCreated.task.sortOrder).toBeGreaterThan(
      topCreated.task.sortOrder
    );
  });
});
