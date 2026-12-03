import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");

describe("M4 Redesign: Budget KPIs, 100% HT Invoices & Mobile Cards", () => {
  it("BudgetDashboardClient uses useShell(), Sheet 01.1 SmartChip, unified 5 Tabs, and R4 cent-exact KPI states", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "src/components/budget/BudgetDashboardClient.tsx"),
      "utf8"
    );
    expect(src).toContain("useShell");
    expect(src).not.toContain('fetch("/api/shell/status"');
    expect(src).toContain("WorkspaceSmartChip");
    expect(src).toContain("Sheet 01.1");
    expect(src).toContain("Gmail #drafts");
    expect(src).toContain("toCents");
    expect(src).toContain("Soldé 100 %");
    expect(src).toContain("Vigilance ");
    expect(src).toContain("Dépassement (");
    expect(src).toContain("100 % HT (zéro TVA)");
    expect(src).toContain('id: "quotes"');
    expect(src).toContain('id: "invoices"');
    expect(src).not.toContain("text-[10px]");
  });

  it("InvoicePipelinePanel has zero non-danger rose-600 primary CTA and keeps 100% HT (zero TVA input)", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "src/components/budget/InvoicePipelinePanel.tsx"),
      "utf8"
    );
    expect(src).not.toContain("bg-rose-600");
    expect(src).toContain("Valider et préparer Pennylane");
    expect(src).toContain("100 % HT (zéro TVA)");
    expect(src).toContain("tvaAmount: 0");
    expect(src).not.toContain("text-[10px]");
  });

  it("BudgetTable & charts enforce >= 11px typography, Soldé 100 %, and 390px mobile card accordion", () => {
    const tableSrc = fs.readFileSync(
      path.join(ROOT, "src/components/budget/BudgetTable.tsx"),
      "utf8"
    );
    expect(tableSrc).toContain('data-testid="budget-mobile-cards"');
    expect(tableSrc).toContain("Soldé 100 %");
    expect(tableSrc).not.toContain("text-[10px]");

    const chartSrc = fs.readFileSync(
      path.join(ROOT, "src/components/budget/CategoryChart.tsx"),
      "utf8"
    );
    expect(chartSrc).not.toContain("text-[10px]");

    const selectorSrc = fs.readFileSync(
      path.join(ROOT, "src/components/budget/BudgetLineSelector.tsx"),
      "utf8"
    );
    expect(selectorSrc).not.toContain("text-[10px]");
  });
});
