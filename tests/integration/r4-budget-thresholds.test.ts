import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeBudgetMetrics, type BudgetLineLike } from "@/lib/budget/calculator";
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

import { GET as getProjects, POST as postProject } from "@/app/api/projects/route";
import { GET as getBudget, POST as postBudget } from "@/app/api/projects/[id]/budget/route";

function makeLine(overrides: Partial<BudgetLineLike>): BudgetLineLike {
  return {
    id: "bl_test",
    category: "PRODUCTION",
    objet: "Poste Test",
    expenseType: "Externe",
    saleQty: 1,
    saleDays: 1,
    saleUnitPrice: 2000,
    saleTotalHt: 2000,
    preOpUnitCost: 1000,
    preOpTotalHt: 1000,
    postOpQty: 1,
    postOpDays: 1,
    postOpUnitCost: 0,
    postOpTotalHt: 0,
    ...overrides,
  };
}

describe("R4.5 — Budget Thresholds (90% Vigilance, Soldé 100% Exact No Alert, > 100% Overrun)", () => {
  let harness: IntegrationHarness;

  beforeEach(() => {
    harness = setupIntegrationHarness();
  });

  afterEach(() => {
    harness.teardown();
  });

  it("evaluates exact cent-precision thresholds in computeBudgetMetrics", () => {
    // 1. 89.99% (899.99 / 1000.00) -> healthy, 0 alerts
    expect(computeBudgetMetrics([makeLine({ postOpTotalHt: 899.99 })]).alerts).toEqual([]);

    // 2. 90.00% exact (900.00 / 1000.00) -> WARNING thresholdPct 90
    const warn90 = computeBudgetMetrics([makeLine({ postOpTotalHt: 900.0 })]);
    expect(warn90.alerts).toHaveLength(1);
    expect(warn90.alerts[0]).toMatchObject({
      level: "WARNING",
      thresholdPct: 90,
      ratioPct: 90,
      unbudgeted: false,
    });

    // 3. 99.99% (999.99 / 1000.00) -> WARNING thresholdPct 90
    const warn99 = computeBudgetMetrics([makeLine({ postOpTotalHt: 999.99 })]);
    expect(warn99.alerts).toHaveLength(1);
    expect(warn99.alerts[0]).toMatchObject({
      level: "WARNING",
      thresholdPct: 90,
      unbudgeted: false,
    });

    // 4. 100.00% exact (333.33 + 333.33 + 333.34 = 1000.00) -> Soldé 100 %, ZERO alerts!
    const exact100 = computeBudgetMetrics([
      makeLine({
        preOpTotalHt: 1000.0,
        postOpTotalHt: 333.33 + 333.33 + 333.34,
      }),
    ]);
    expect(exact100.alerts).toEqual([]);
    expect(exact100.summary.postOpTotalHt).toBe(1000);

    // 5. IEEE-754 float trap: 0.1 + 0.2 against 0.30 -> exact 100%, ZERO alerts!
    const ieeeExact = computeBudgetMetrics([
      makeLine({
        preOpTotalHt: 0.3,
        postOpTotalHt: 0.1 + 0.2,
      }),
    ]);
    expect(ieeeExact.alerts).toEqual([]);

    // 6. 100.01% (1000.01 / 1000.00) -> CRITICAL thresholdPct 100
    const over100 = computeBudgetMetrics([makeLine({ postOpTotalHt: 1000.01 })]);
    expect(over100.alerts).toHaveLength(1);
    expect(over100.alerts[0]).toMatchObject({
      level: "CRITICAL",
      thresholdPct: 100,
      unbudgeted: false,
    });

    // 7. Unbudgeted: preOp = 0, postOp > 0 -> CRITICAL unbudgeted: true
    const unbudgeted = computeBudgetMetrics([
      makeLine({ preOpTotalHt: 0, postOpTotalHt: 0.01 }),
    ]);
    expect(unbudgeted.alerts).toHaveLength(1);
    expect(unbudgeted.alerts[0]).toMatchObject({
      level: "CRITICAL",
      thresholdPct: 100,
      unbudgeted: true,
    });
  });

  it("reflects <90% SAIN, 90..99.99% VIGILANCE, exact 100% Soldé (SAIN, 0 alerts), and >100% CRITIQUE across /budget and /projects", async () => {
    const createProject = async (cp: string, preOp: number, postOp: number) => {
      const pRes = await postProject(
        jsonRequest("http://localhost/api/projects", "POST", {
          codeProjet: cp,
          client: `Client ${cp}`,
          nomJeu: "Fortnite",
          isSandbox: true,
          provisionDrive: false,
        })
      );
      const { project } = (await pRes.json()) as { project: { id: string } };
      await postBudget(
        jsonRequest(`http://localhost/api/projects/${project.id}/budget`, "POST", {
          category: "PRODUCTION",
          objet: "Ligne Test",
          expenseType: "Externe",
          saleTotalHt: preOp * 2,
          preOpTotalHt: preOp,
          postOpQty: 1,
          postOpDays: 1,
          postOpUnitCost: postOp,
          postOpTotalHt: postOp,
        }),
        { params: Promise.resolve({ id: project.id }) }
      );
      return project.id;
    };

    const id89 = await createProject("326101", 1000, 894);
    const id90 = await createProject("326102", 1000, 900);
    const id100 = await createProject("326103", 1000, 1000);
    const id101 = await createProject("326104", 1000, 1000.01);

    // Budget API alerts check
    const b89 = (await (
      await getBudget(jsonRequest(`http://localhost/api/projects/${id89}/budget`, "GET"), {
        params: Promise.resolve({ id: id89 }),
      })
    ).json()) as { alerts: unknown[] };
    expect(b89.alerts).toHaveLength(0);

    const b90 = (await (
      await getBudget(jsonRequest(`http://localhost/api/projects/${id90}/budget`, "GET"), {
        params: Promise.resolve({ id: id90 }),
      })
    ).json()) as { alerts: Array<{ level: string; thresholdPct: number }> };
    expect(b90.alerts).toHaveLength(1);
    expect(b90.alerts[0]).toMatchObject({ level: "WARNING", thresholdPct: 90 });

    const b100 = (await (
      await getBudget(jsonRequest(`http://localhost/api/projects/${id100}/budget`, "GET"), {
        params: Promise.resolve({ id: id100 }),
      })
    ).json()) as { alerts: unknown[] };
    expect(b100.alerts).toHaveLength(0);

    const b101 = (await (
      await getBudget(jsonRequest(`http://localhost/api/projects/${id101}/budget`, "GET"), {
        params: Promise.resolve({ id: id101 }),
      })
    ).json()) as { alerts: Array<{ level: string; thresholdPct: number }> };
    expect(b101.alerts).toHaveLength(1);
    expect(b101.alerts[0]).toMatchObject({ level: "CRITICAL", thresholdPct: 100 });

    // Portfolio GET /api/projects health & healthReasons check
    const portfolioRes = await getProjects(
      jsonRequest("http://localhost/api/projects", "GET")
    );
    expect(portfolioRes.status).toBe(200);
    const { projects } = (await portfolioRes.json()) as {
      projects: Array<{
        id: string;
        health: string;
        healthReasons: string[];
        budget: { consumedPct: number; budgetAlertCount: number };
      }>;
    };

    const p89 = projects.find((p) => p.id === id89)!;
    const p90 = projects.find((p) => p.id === id90)!;
    const p100 = projects.find((p) => p.id === id100)!;
    const p101 = projects.find((p) => p.id === id101)!;

    expect(p89.health).toBe("SAIN");
    expect(p89.budget.budgetAlertCount).toBe(0);

    expect(p90.health).toBe("VIGILANCE");
    expect(p90.budget.budgetAlertCount).toBe(1);

    expect(p100.health).toBe("SAIN");
    expect(p100.budget.consumedPct).toBe(100);
    expect(p100.budget.budgetAlertCount).toBe(0);
    expect(p100.healthReasons).toContain("Budget soldé à 100%");

    expect(p101.health).toBe("CRITIQUE");
    expect(p101.budget.budgetAlertCount).toBe(1);
  });
});
