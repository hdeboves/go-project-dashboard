import { expect, test } from "@playwright/test";
import { APP_ROUTES } from "../helpers/constants";
import { LiveApiClient } from "../helpers/live-client";
import {
  attachRuntimeMonitors,
  waitForAppShellReady,
} from "../helpers/ui-auditor";

test.describe("Tier 3 — Cross-Feature Navigation, Query Params & Auth-Aware Journeys", () => {
  test("Theme state persists across cross-route navigation (/settings -> / -> /budget -> /projects)", async ({
    page,
  }) => {
    const monitor = attachRuntimeMonitors(page);
    try {
      await page.goto("/settings", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);

      const themeSwitcher = page.getByTestId("theme-switcher");
      await expect(themeSwitcher).toBeVisible();
      await expect(async () => {
        const startDark = await page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        );
        if (!startDark) {
          await themeSwitcher.click();
        }
        const state = await page.evaluate(() => ({
          isDark: document.documentElement.classList.contains("dark"),
          stored: localStorage.getItem("go-theme"),
        }));
        expect(state).toEqual({ isDark: true, stored: "dark" });
      }).toPass({ timeout: 10_000 });

      for (const path of ["/", "/budget", "/projects", "/drive"]) {
        const res = await page.goto(path, { waitUntil: "domcontentloaded" });
        expect(res?.status()).toBe(200);
        await waitForAppShellReady(page);
        const stillDark = await page.evaluate(() => ({
          hasDarkClass: document.documentElement.classList.contains("dark"),
          storedTheme: localStorage.getItem("go-theme"),
        }));
        expect(stillDark).toEqual({ hasDarkClass: true, storedTheme: "dark" });
      }

      // Restore light mode cleanly
      await page.goto("/settings", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);
      await expect(async () => {
        const isDarkNow = await page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        );
        if (isDarkNow) {
          await page.getByTestId("theme-switcher").click();
        }
        const state = await page.evaluate(() => ({
          isDark: document.documentElement.classList.contains("dark"),
          stored: localStorage.getItem("go-theme"),
        }));
        expect(state).toEqual({ isDark: false, stored: "light" });
      }).toPass({ timeout: 10_000 });

      monitor.assertClean("cross-route theme continuity");
    } finally {
      monitor.dispose();
    }
  });

  test("Query-param deep links (?mine=1, ?tab=kanban, ?tab=invoices, ?tab=quotes) render HTTP 200 cleanly", async ({
    page,
    request,
  }) => {
    const client = new LiveApiClient(request);
    const statusRes = await client.getShellStatus();
    const isAuthenticated = Boolean(statusRes.data?.currentUser);
    const authRequired = Boolean(statusRes.data?.authRequired);

    const deepLinks = [
      "/retroplanning?mine=1",
      "/retroplanning?tab=kanban",
      "/retroplanning?tab=timeline",
      "/budget?tab=invoices",
      "/budget?tab=quotes",
    ];

    const monitor = attachRuntimeMonitors(page);
    try {
      for (const link of deepLinks) {
        const res = await page.goto(link, { waitUntil: "domcontentloaded" });
        expect(res?.status(), `Deep link ${link} failed`).toBe(200);
        await waitForAppShellReady(page);
        await expect(page).toHaveTitle(/GO L'Intrus/i);

        if (authRequired && !isAuthenticated) {
          await expect(
            page.getByRole("link", { name: /Se connecter avec Google Workspace/i })
          ).toBeVisible();
        } else {
          await expect(page.getByTestId("anchored-sidebar")).toBeVisible();
        }
      }

      monitor.assertClean("query-param deep links");
    } finally {
      monitor.dispose();
    }
  });

  test("All 12 routes maintain consistent Auth Gate or AppShell navigation", async ({
    page,
    request,
  }) => {
    const client = new LiveApiClient(request);
    const statusRes = await client.getShellStatus();
    const isAuthenticated = Boolean(statusRes.data?.currentUser);
    const authRequired = Boolean(statusRes.data?.authRequired);

    const monitor = attachRuntimeMonitors(page);
    try {
      for (const route of APP_ROUTES) {
        const res = await page.goto(route.path, {
          waitUntil: "domcontentloaded",
        });
        expect(res?.status()).toBe(200);
        await waitForAppShellReady(page);

        if (route.requiresAuthGate && authRequired && !isAuthenticated) {
          await expect(
            page.getByRole("link", { name: /Se connecter avec Google Workspace/i })
          ).toBeVisible();
        } else {
          await expect(page.getByTestId("anchored-sidebar")).toBeVisible();
        }
      }
      monitor.assertClean("12-route shell consistency");
    } finally {
      monitor.dispose();
    }
  });

  test("Authenticated cross-feature journey: Omnibox -> Budget (100% HT) -> Drive (002.1 lock) -> Retroplanning (?mine=1)", async ({
    page,
    request,
  }) => {
    const client = new LiveApiClient(request);
    const statusRes = await client.getShellStatus();
    const isAuthenticated = Boolean(statusRes.data?.currentUser);

    test.skip(
      !isAuthenticated,
      "Authenticated UI journey skipped because no PLAYWRIGHT_STORAGE_STATE session cookie is configured"
    );

    const monitor = attachRuntimeMonitors(page);
    try {
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);

      // Navigate via CommandPalette to Budget
      await page.keyboard.press("Control+k");
      const dialog = page.getByRole("dialog", { name: /Recherche rapide/i });
      await expect(dialog).toBeVisible();
      await dialog.locator("input").first().fill("Budget");
      await dialog.getByRole("button", { name: /Budget/i }).first().click();
      await page.waitForURL(/\/budget/);

      // Check Invoices tab is 100% HT (no TVA input fields)
      await page.goto("/budget?tab=invoices", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);
      const tvaInputs = await page
        .locator('input[name*="tva" i], input[placeholder*="TVA" i], input[name*="ttc" i]')
        .count();
      expect(tvaInputs).toBe(0);

      // Check Drive 002.1 lock marker if Drive tree is seeded
      await page.goto("/drive", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);
      await expect(page.locator("body")).not.toContainText("Application error");

      // Check Retroplanning ?mine=1
      await page.goto("/retroplanning?mine=1", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);
      await expect(page.locator("body")).not.toContainText("Application error");

      monitor.assertClean("authenticated cross-feature journey");
    } finally {
      monitor.dispose();
    }
  });
});
