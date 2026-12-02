import { expect, test } from "@playwright/test";
import { REPRESENTATIVE_AUDIT_ROUTES } from "../helpers/constants";
import { LiveApiClient } from "../helpers/live-client";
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

const THEMES = ["light", "dark"] as const;

test.describe("Tier 2 — Responsive (1440px & 390px), A11y & Design System", () => {
  for (const theme of THEMES) {
    for (const routePath of REPRESENTATIVE_AUDIT_ROUTES) {
      test(`${routePath} [${theme}] passes overflow, typography, contrast, touch target & CTA checks`, async ({
        page,
      }, testInfo) => {
        const isMobile = testInfo.project.name === "mobile-390";
        const monitor = attachRuntimeMonitors(page);

        try {
          const response = await page.goto(routePath, {
            waitUntil: "domcontentloaded",
          });
          expect(response?.status()).toBe(200);
          await waitForAppShellReady(page);
          await applyTheme(page, theme);

          // 1. Zero horizontal overflow on both 1440px and 390px
          await auditZeroHorizontalOverflow(
            page,
            `${routePath} (${testInfo.project.name}, ${theme})`
          );

          // 2. Minimum typography floor (>= 11px)
          const fontViolations = await auditTypographyFloor(page);
          expect(
            fontViolations,
            `Sub-11px text found on ${routePath} (${theme}): ${JSON.stringify(fontViolations)}`
          ).toEqual([]);

          // 3. WCAG 2.1 AA contrast (>= 4.5:1 normal / >= 3.0:1 large)
          const contrastViolations = await auditWcagContrast(page);
          expect(
            contrastViolations,
            `WCAG AA contrast violations on ${routePath} (${theme}): ${JSON.stringify(contrastViolations)}`
          ).toEqual([]);

          // 4. Non-danger rose-600 primary CTA ban
          const roseViolations = await auditNoNonDangerRose600Ctas(page);
          expect(
            roseViolations,
            `Non-danger rose-600 CTAs found on ${routePath}: ${JSON.stringify(roseViolations)}`
          ).toEqual([]);

          // 5. tabular-nums on numeric financial/KPI cells when present
          const tabularViolations = await auditTabularNumsOnFinancialCells(page);
          expect(
            tabularViolations,
            `Missing tabular-nums on financial cells on ${routePath}: ${JSON.stringify(tabularViolations)}`
          ).toEqual([]);

          // 6. Mobile 390px touch targets >= 44x44px
          if (isMobile) {
            const touchViolations = await auditMobileTouchTargets(page);
            expect(
              touchViolations,
              `Mobile (<44px) touch targets on ${routePath}: ${JSON.stringify(touchViolations)}`
            ).toEqual([]);
          }

          monitor.assertClean(`${routePath} (${testInfo.project.name}, ${theme})`);
        } finally {
          monitor.dispose();
        }
      });
    }
  }

  test("Keyboard focus navigation and Escape closing behavior work cleanly", async ({
    page,
    request,
  }, testInfo) => {
    const client = new LiveApiClient(request);
    const statusRes = await client.getShellStatus();
    const isAuthenticated = Boolean(statusRes.data?.currentUser);
    const authRequired = Boolean(statusRes.data?.authRequired);
    const isMobile = testInfo.project.name === "mobile-390";

    const targetPath = authRequired && !isAuthenticated ? "/settings" : "/";
    const monitor = attachRuntimeMonitors(page);
    try {
      await page.goto(targetPath, { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);

      // Tab moves focus onto an interactive element
      await page.keyboard.press("Tab");
      const activeTag = await page.evaluate(
        () => document.activeElement?.tagName.toLowerCase() ?? ""
      );
      expect(["a", "button", "input", "select", "textarea"]).toContain(activeTag);

      // Open CommandPalette via quick search button and close via Escape
      const searchBtn = page.getByTestId("quick-search-btn");
      await expect(searchBtn).toBeVisible();
      await searchBtn.click();

      const dialog = page.getByRole("dialog", { name: /Recherche rapide/i });
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();

      // On mobile 390px, open and close the hamburger drawer with Escape
      if (isMobile) {
        const openMenuBtn = page.getByRole("button", { name: /Ouvrir le menu/i });
        await expect(openMenuBtn).toBeVisible();
        await openMenuBtn.click();
        const sidebar = page.getByTestId("anchored-sidebar");
        await expect(sidebar).toHaveClass(/(?:^|\s)translate-x-0(?:\s|$)/);
        await expect(sidebar).toBeInViewport();
        await page.keyboard.press("Escape");
        await expect(sidebar).not.toBeInViewport();
        await expect(sidebar).toHaveClass(/-translate-x-full/);
      }

      monitor.assertClean(`keyboard/escape (${testInfo.project.name})`);
    } finally {
      monitor.dispose();
    }
  });
});
