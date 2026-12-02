import { expect, test } from "@playwright/test";
import { APP_ROUTES, R4_OAUTH_RULES } from "../helpers/constants";
import { LiveApiClient } from "../helpers/live-client";
import {
  attachRuntimeMonitors,
  waitForAppShellReady,
} from "../helpers/ui-auditor";

test.describe("Tier 1 — All 12 Routes, Auth Gate & AppShell", () => {
  for (const route of APP_ROUTES) {
    test(`Route ${route.path} (${route.label}) renders HTTP 200 with clean runtime`, async ({
      page,
      request,
    }) => {
      const client = new LiveApiClient(request);
      const statusRes = await client.getShellStatus();
      expect(statusRes.status).toBe(200);
      const isAuthenticated = Boolean(statusRes.data?.currentUser);
      const authRequired = Boolean(statusRes.data?.authRequired);

      const monitor = attachRuntimeMonitors(page);
      try {
        const response = await page.goto(route.path, {
          waitUntil: "domcontentloaded",
        });
        expect(response, `Expected HTTP response for ${route.path}`).not.toBeNull();
        expect(response?.status()).toBe(200);

        await waitForAppShellReady(page);
        await expect(page).toHaveTitle(/GO L'Intrus/i);

        if (route.path === "/settings") {
          // /settings is always accessible without Auth Gate so Workspace can be configured
          await expect(
            page.getByRole("heading", { name: /Paramètres/i })
          ).toBeVisible();
          await expect(
            page.locator("body")
          ).not.toContainText("Se connecter avec Google Workspace");
        } else if (authRequired && !isAuthenticated) {
          // Workspace Auth Gate must protect all 11 operational routes
          await expect(
            page.getByRole("heading", { name: /GO L'Intrus/i })
          ).toBeVisible();
          const loginLink = page.getByRole("link", {
            name: /Se connecter avec Google Workspace/i,
          });
          await expect(loginLink).toBeVisible();
          await expect(loginLink).toHaveAttribute(
            "href",
            "/api/auth/google/start"
          );
          const bodyText = await page.locator("body").innerText();
          for (const domain of R4_OAUTH_RULES.ALLOWED_WORKSPACE_DOMAINS) {
            expect(bodyText).toContain(domain);
          }
        } else {
          // Authenticated AppShell
          await expect(
            page.getByTestId("anchored-sidebar")
          ).toBeVisible();
          await expect(page.getByTestId("theme-switcher")).toBeVisible();
          await expect(page.getByTestId("sandbox-mode-badge")).toBeVisible();
        }

        monitor.assertClean(`route ${route.path}`);
      } finally {
        monitor.dispose();
      }
    });
  }

  test("Light/Dark theme persists across reload via go-theme and html.dark", async ({
    page,
  }) => {
    const monitor = attachRuntimeMonitors(page);
    try {
      await page.goto("/settings", { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);

      const themeSwitcher = page.getByTestId("theme-switcher");
      await expect(themeSwitcher).toBeVisible();

      // Ensure starting in light, then toggle to dark (guarded against hydration lag)
      await expect(async () => {
        const initiallyDark = await page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        );
        if (initiallyDark) {
          await themeSwitcher.click();
        }
        const isDarkAfter = await page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        );
        expect(isDarkAfter).toBe(false);
      }).toPass({ timeout: 10_000 });

      await expect(async () => {
        const currentDark = await page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        );
        if (!currentDark) {
          await themeSwitcher.click();
        }
        const state = await page.evaluate(() => ({
          isDark: document.documentElement.classList.contains("dark"),
          stored: localStorage.getItem("go-theme"),
          colorScheme: document.documentElement.style.colorScheme,
        }));
        expect(state).toEqual({
          isDark: true,
          stored: "dark",
          colorScheme: "dark",
        });
      }).toPass({ timeout: 10_000 });

      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);

      const afterReload = await page.evaluate(() => ({
        isDark: document.documentElement.classList.contains("dark"),
        stored: localStorage.getItem("go-theme"),
      }));
      expect(afterReload).toEqual({ isDark: true, stored: "dark" });

      // Toggle back to light cleanly
      await expect(async () => {
        const currentDark = await page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        );
        if (currentDark) {
          await page.getByTestId("theme-switcher").click();
        }
        const state = await page.evaluate(() => ({
          isDark: document.documentElement.classList.contains("dark"),
          stored: localStorage.getItem("go-theme"),
        }));
        expect(state).toEqual({ isDark: false, stored: "light" });
      }).toPass({ timeout: 10_000 });

      monitor.assertClean("theme persistence");
    } finally {
      monitor.dispose();
    }
  });

  test("⌘K / Ctrl+K opens CommandPalette dialog and Escape closes it (when shell active)", async ({
    page,
    request,
  }) => {
    const client = new LiveApiClient(request);
    const statusRes = await client.getShellStatus();
    const isAuthenticated = Boolean(statusRes.data?.currentUser);
    const authRequired = Boolean(statusRes.data?.authRequired);

    // /settings always mounts AppShell, so ⌘K can also be verified on /settings or authenticated /
    const targetPath = authRequired && !isAuthenticated ? "/settings" : "/";
    const monitor = attachRuntimeMonitors(page);
    try {
      await page.goto(targetPath, { waitUntil: "domcontentloaded" });
      await waitForAppShellReady(page);

      await expect(page.getByTestId("quick-search-btn")).toBeVisible();
      await page.keyboard.press("Control+k");

      const dialog = page.getByRole("dialog", { name: /Recherche rapide/i });
      await expect(dialog).toBeVisible();

      const searchInput = dialog.locator("input").first();
      await searchInput.fill("Budget");
      await expect(dialog).toContainText(/Budget/i);

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();

      monitor.assertClean("command palette");
    } finally {
      monitor.dispose();
    }
  });
});
