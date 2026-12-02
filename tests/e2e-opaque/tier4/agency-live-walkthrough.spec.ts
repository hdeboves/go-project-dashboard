import { expect, test } from "@playwright/test";
import {
  APP_ROUTES,
  R4_BUDGET_THRESHOLDS,
  R4_OAUTH_RULES,
} from "../helpers/constants";
import {
  LiveApiClient,
  assertNoSecretLeakage,
} from "../helpers/live-client";
import {
  applyTheme,
  attachRuntimeMonitors,
  auditMobileTouchTargets,
  auditNoNonDangerRose600Ctas,
  auditTabularNumsOnFinancialCells,
  auditTypographyFloor,
  auditWcagContrast,
  auditZeroHorizontalOverflow,
  waitForAppShellReady,
} from "../helpers/ui-auditor";

test.describe("Tier 4 — Live Production Agency Walkthrough (R4 Acceptance Criteria)", () => {
  test("Live Vercel walkthrough: 12 routes, OAuth Draft-First scopes, /settings diagnostics & multi-theme layout", async ({
    page,
    request,
  }, testInfo) => {
    const client = new LiveApiClient(request);

    // 1. Verify shell status & OAuth R4 Draft-First invariant
    const statusRes = await client.getShellStatus();
    expect(statusRes.status).toBe(200);
    assertNoSecretLeakage(statusRes.data, "/api/shell/status");

    const oauthRes = await client.getOAuthStartJson();
    expect(oauthRes.status).toBe(200);
    const oauthUrl = new URL(oauthRes.data!.authUrl!);
    const scopes = (oauthUrl.searchParams.get("scope") ?? "")
      .split(/\s+/)
      .filter(Boolean);
    for (const required of R4_OAUTH_RULES.REQUIRED_WORKSPACE_SCOPES) {
      expect(scopes).toContain(required);
    }
    expect(scopes.join(" ").toLowerCase()).not.toContain("gmail.send");

    // 2. Verify /settings diagnostics & PROD protection banner in Light and Dark themes
    const monitor = attachRuntimeMonitors(page);
    try {
      await page.goto("/settings", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);

      await expect(
        page.getByRole("heading", { name: /Paramètres/i })
      ).toBeVisible();
      await expect(page.getByTestId("prod-lock-banner")).toContainText(
        /protégés/i
      );
      await expect(page.locator("#pennylaneEmail")).toHaveValue(/@/);

      for (const theme of ["light", "dark"] as const) {
        await applyTheme(page, theme);
        await auditZeroHorizontalOverflow(
          page,
          `/settings (${testInfo.project.name}, ${theme})`
        );
      }

      // 3. Traverse all 12 routes verifying HTTP 200, zero 500s, zero horizontal overflow
      const isAuthenticated = Boolean(statusRes.data?.currentUser);
      const authRequired = Boolean(statusRes.data?.authRequired);

      for (const route of APP_ROUTES) {
        const res = await page.goto(route.path, {
          waitUntil: "domcontentloaded",
        });
        expect(
          res?.status(),
          `Live route ${route.path} returned ${res?.status()}`
        ).toBe(200);
        await waitForAppShellReady(page);

        await auditZeroHorizontalOverflow(
          page,
          `${route.path} (${testInfo.project.name})`
        );

        if (route.requiresAuthGate && authRequired && !isAuthenticated) {
          await expect(
            page.getByRole("link", {
              name: /Se connecter avec Google Workspace/i,
            })
          ).toBeVisible();
        }
      }

      monitor.assertClean(`Tier 4 walkthrough (${testInfo.project.name})`);
    } finally {
      monitor.dispose();
    }
  });

  test("Authenticated agency walkthrough across operational workspaces (full UI auditor + R4 UI invariants)", async ({
    page,
    request,
  }, testInfo) => {
    const client = new LiveApiClient(request);
    const statusRes = await client.getShellStatus();
    const isAuthenticated = Boolean(statusRes.data?.currentUser);
    const isMobile = testInfo.project.name === "mobile-390";

    test.skip(
      !isAuthenticated,
      "Authenticated agency walkthrough requires PLAYWRIGHT_STORAGE_STATE"
    );

    const monitor = attachRuntimeMonitors(page);
    try {
      const workspaces = [
        "/",
        "/projects",
        "/budget",
        "/drive",
        "/meetings",
        "/retroplanning",
        "/calendar",
        "/weeklys",
        "/reporting",
      ];

      for (const path of workspaces) {
        const res = await page.goto(path, { waitUntil: "domcontentloaded" });
        expect(res?.status()).toBe(200);
        await waitForAppShellReady(page);
        await expect(page.getByTestId("anchored-sidebar")).toBeVisible();

        for (const theme of ["light", "dark"] as const) {
          await applyTheme(page, theme);
          await auditZeroHorizontalOverflow(
            page,
            `${path} (${testInfo.project.name}, ${theme})`
          );

          const fontViolations = await auditTypographyFloor(page);
          expect(
            fontViolations,
            `Sub-11px text on ${path} (${theme}): ${JSON.stringify(fontViolations)}`
          ).toEqual([]);

          const contrastViolations = await auditWcagContrast(page);
          expect(
            contrastViolations,
            `WCAG AA contrast violations on ${path} (${theme}): ${JSON.stringify(contrastViolations)}`
          ).toEqual([]);

          const roseViolations = await auditNoNonDangerRose600Ctas(page);
          expect(
            roseViolations,
            `Non-danger rose-600 CTAs on ${path} (${theme}): ${JSON.stringify(roseViolations)}`
          ).toEqual([]);

          const tabularViolations = await auditTabularNumsOnFinancialCells(page);
          expect(
            tabularViolations,
            `Missing tabular-nums on ${path} (${theme}): ${JSON.stringify(tabularViolations)}`
          ).toEqual([]);

          if (isMobile) {
            const touchViolations = await auditMobileTouchTargets(page);
            expect(
              touchViolations,
              `Mobile (<44px) touch targets on ${path} (${theme}): ${JSON.stringify(touchViolations)}`
            ).toEqual([]);
          }
        }
      }

      // R4.4 & R4.5: Budget 100% HT (zero TVA) & threshold markers (90% / Soldé 100 % / >100%)
      await page.goto("/budget", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);
      const budgetText = await page.locator("main").innerText();
      expect(budgetText).not.toMatch(/seuil.*85\s*%|alerte.*85\s*%/i);
      if (/100\s*%/.test(budgetText) && /sold[ée]/i.test(budgetText)) {
        expect(budgetText).toContain(R4_BUDGET_THRESHOLDS.SOLDE_LABEL);
      }

      await page.goto("/budget?tab=invoices", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);
      const tvaInputs = await page
        .locator(
          'input[name*="tva" i], input[placeholder*="TVA" i], input[name*="ttc" i]'
        )
        .count();
      expect(tvaInputs, "R4.4 violation: TVA/TTC input found in /budget?tab=invoices").toBe(0);
      const invoicesText = await page.locator("main").innerText();
      expect(invoicesText).toMatch(/100\s*%\s*HT|Montant\s+HT|\bHT\b/i);

      // R4.1 & R4.2: Drive 02.1 lock chip & PROD immutability guard
      await page.goto("/drive", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);
      const driveText = await page.locator("main").innerText();
      expect(driveText).toMatch(/02\.1|002\.1|verrou|non synchronis/i);

      // R4.1: Retroplanning 02.1 lock chip & manual-only export guard
      await page.goto("/retroplanning", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);
      const retroText = await page.locator("main").innerText();
      expect(retroText).toMatch(/02\.1|002\.1|verrou|\[EXT\]/i);

      // R4.2: Calendar secondary-calendar enforcement (never primary)
      await page.goto("/calendar", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);
      const calText = await page.locator("main").innerText();
      expect(calText).not.toMatch(/agenda\s+principal\s*\(\s*primary\s*\)/i);

      monitor.assertClean(
        `authenticated agency walkthrough (${testInfo.project.name})`
      );
    } finally {
      monitor.dispose();
    }
  });
});
