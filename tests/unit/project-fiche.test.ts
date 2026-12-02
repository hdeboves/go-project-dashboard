import { describe, expect, it } from "vitest";
import {
  formatWebsiteDisplay,
  normalizeWebsiteUrl,
  parseProjectFiche,
  summarizeFicheDiff,
} from "@/lib/projects/fiche";

describe("Project Fiche helpers", () => {
  it("hydrates default client and derived dates when ficheJson is empty", () => {
    const fiche = parseProjectFiche("{}", {
      clientName: "Caisse d'Épargne",
      derivedStartDate: "2026-09-01",
      derivedEndDate: "2026-12-15",
    });
    expect(fiche.clients).toHaveLength(1);
    expect(fiche.clients[0]).toMatchObject({
      name: "Caisse d'Épargne",
      role: "CLIENT_FINAL",
      websiteUrl: "",
    });
    expect(fiche.startDate).toBe("2026-09-01");
    expect(fiche.endDate).toBe("2026-12-15");
  });

  it("normalizes and formats client website URLs", () => {
    expect(normalizeWebsiteUrl("gamersorigin.com")).toBe(
      "https://gamersorigin.com"
    );
    expect(formatWebsiteDisplay("https://www.caisse-epargne.fr/")).toBe(
      "caisse-epargne.fr"
    );
  });

  it("summarizes fiche diffs cleanly including validated deliverables", () => {
    const base = parseProjectFiche("{}", { clientName: "Cristaline" });
    const next = {
      ...base,
      brief: "Activation Gaming Q4",
      risks: "Délai validation juridique",
      deliverables: [
        {
          id: "d1",
          title: "Key Art principal",
          category: "Créa",
          dueDate: "",
          validated: true,
          validatedBy: "Paul",
          validatedAt: "2026-12-02T15:00:00Z",
        },
      ],
    };
    const summary = summarizeFicheDiff(base, next);
    expect(summary).toContain("brief");
    expect(summary).toContain("livrable validé (« Key Art principal »)");
    expect(summary).toContain("risques");
  });
});
