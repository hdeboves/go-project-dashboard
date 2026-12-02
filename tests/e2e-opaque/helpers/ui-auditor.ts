/**
 * Opaque-Box DOM, Accessibility, Responsive, Typography & Contrast Auditors.
 * Pure browser-observable checks with zero internal src/ imports.
 */

import { expect, type Page } from "@playwright/test";
import { UI_THRESHOLDS } from "./constants";

export interface RuntimeMonitor {
  consoleErrors: string[];
  pageErrors: string[];
  serverErrors: Array<{ url: string; status: number }>;
  assertClean: (contextLabel: string) => void;
  dispose: () => void;
}

export function attachRuntimeMonitors(page: Page): RuntimeMonitor {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: Array<{ url: string; status: number }> = [];

  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  };
  const onPageError = (err: Error) => {
    pageErrors.push(err.message || String(err));
  };
  const onResponse = (res: { url: () => string; status: () => number }) => {
    const status = res.status();
    if (status >= 500) {
      serverErrors.push({ url: res.url(), status });
    }
  };

  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("response", onResponse);

  return {
    consoleErrors,
    pageErrors,
    serverErrors,
    assertClean(contextLabel: string) {
      expect(
        serverErrors,
        `HTTP >= 500 responses on ${contextLabel}: ${JSON.stringify(serverErrors)}`
      ).toEqual([]);
      expect(
        pageErrors,
        `Uncaught pageerror on ${contextLabel}: ${JSON.stringify(pageErrors)}`
      ).toEqual([]);
      expect(
        consoleErrors,
        `console.error on ${contextLabel}: ${JSON.stringify(consoleErrors)}`
      ).toEqual([]);
    },
    dispose() {
      page.off("console", onConsole);
      page.off("pageerror", onPageError);
      page.off("response", onResponse);
    },
  };
}

export async function waitForAppShellReady(page: Page): Promise<void> {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
  // Wait until document is complete, React client hydration has attached event props,
  // and /api/shell/status has settled (Auth Gate vs AppShell).
  await page
    .waitForFunction(
      () => {
        if (document.readyState !== "complete") return false;
        const bodyText = document.body?.innerText ?? "";
        const hasAuthGate = bodyText.includes(
          "Se connecter avec Google Workspace"
        );
        const hasSidebar = Boolean(
          document.querySelector('[data-testid="anchored-sidebar"]')
        );
        const hasSettingsHeading =
          window.location.pathname === "/settings" &&
          bodyText.includes("Paramètres");
        if (!hasAuthGate && !hasSidebar && !hasSettingsHeading) return false;

        // Verify React hydration attached fiber/props to interactive shell controls
        const interactiveEl =
          document.querySelector('[data-testid="theme-switcher"]') ||
          document.querySelector('[data-testid="quick-search-btn"]') ||
          document.querySelector('a[href="/api/auth/google/start"]');
        if (!interactiveEl) return false;

        const isHydrated = Object.keys(interactiveEl).some(
          (k) => k.startsWith("__reactProps$") || k.startsWith("__reactFiber$")
        );
        if (!isHydrated) return false;

        if (hasAuthGate) return true;

        const shellSettled = performance
          .getEntriesByType("resource")
          .some(
            (entry) =>
              entry.name.includes("/api/shell/status") &&
              (entry as PerformanceResourceTiming).responseEnd > 0
          );
        return shellSettled;
      },
      undefined,
      { timeout: 15_000 }
    )
    .catch(() => undefined);
}

export async function applyTheme(
  page: Page,
  theme: "light" | "dark"
): Promise<void> {
  await page.evaluate((next) => {
    localStorage.setItem("go-theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.style.colorScheme = next;
  }, theme);
  await page.waitForTimeout(100);
}

export async function auditZeroHorizontalOverflow(
  page: Page,
  contextLabel: string
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${contextLabel}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

export interface FontViolation {
  tag: string;
  text: string;
  fontSizePx: number;
}

export async function auditTypographyFloor(
  page: Page,
  minPx = UI_THRESHOLDS.MIN_FONT_SIZE_PX
): Promise<FontViolation[]> {
  return page.evaluate((floorPx) => {
    function isHiddenInHierarchy(el: Element): boolean {
      if (el.closest('[aria-hidden="true"]')) return true;
      let cur: Element | null = el;
      while (cur) {
        const cs = window.getComputedStyle(cur);
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          parseFloat(cs.opacity || "1") === 0
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    }

    const violations: FontViolation[] = [];
    const candidates = document.querySelectorAll(
      "h1, h2, h3, h4, h5, h6, p, span, a, button, label, td, th, li, strong, small, code, dt, dd, em, b, kbd, summary, div"
    );
    for (const el of Array.from(candidates)) {
      if (isHiddenInHierarchy(el)) continue;
      // Only check leaf or direct-text elements to avoid duplicating container nodes
      const directText = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent?.trim() ?? "")
        .join(" ")
        .trim();
      if (!directText) continue;

      const rect = el.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        rect.right <= 0 ||
        rect.left >= window.innerWidth
      ) {
        continue;
      }
      if (rect.width <= 1 && rect.height <= 1) continue;

      const style = window.getComputedStyle(el);
      const fontSizePx = parseFloat(style.fontSize || "0");
      if (fontSizePx > 0 && fontSizePx < floorPx) {
        violations.push({
          tag: el.tagName.toLowerCase(),
          text: directText.slice(0, 50),
          fontSizePx,
        });
      }
    }
    return violations;
  }, minPx);
}

export interface TouchTargetViolation {
  tag: string;
  text: string;
  width: number;
  height: number;
}

export async function auditMobileTouchTargets(
  page: Page,
  minPx = UI_THRESHOLDS.MIN_TOUCH_TARGET_PX
): Promise<TouchTargetViolation[]> {
  return page.evaluate((floorPx) => {
    function isHiddenInHierarchy(el: Element): boolean {
      let cur: Element | null = el;
      while (cur) {
        const cs = window.getComputedStyle(cur);
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          parseFloat(cs.opacity || "1") === 0
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    }

    const violations: TouchTargetViolation[] = [];
    const selector =
      'main button, main a[href], main input:not([type="hidden"]), main select, main textarea, main [role="button"], a[href*="google/start"]';
    const els = document.querySelectorAll(selector);
    for (const el of Array.from(els)) {
      if (isHiddenInHierarchy(el)) continue;
      const rect = el.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        rect.right <= 0 ||
        rect.left >= window.innerWidth
      ) {
        continue;
      }
      // Skip inline links inside prose paragraphs
      if (el.tagName.toLowerCase() === "a" && el.closest("p")) continue;

      if (rect.width < floorPx || rect.height < floorPx) {
        const label =
          el.getAttribute("aria-label") ||
          el.textContent?.trim() ||
          el.getAttribute("id") ||
          el.tagName;
        violations.push({
          tag: el.tagName.toLowerCase(),
          text: label.slice(0, 50),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    }
    return violations;
  }, minPx);
}

export interface ContrastViolation {
  tag: string;
  text: string;
  ratio: number;
  required: number;
  fg: string;
  bg: string;
}

export async function auditWcagContrast(
  page: Page
): Promise<ContrastViolation[]> {
  return page.evaluate(
    ({ normalMin, largeMin }) => {
      type Rgba = { r: number; g: number; b: number; a: number };
      type Rgb = { r: number; g: number; b: number };

      const colorCanvas = document.createElement("canvas");
      colorCanvas.width = 1;
      colorCanvas.height = 1;
      const colorCtx = colorCanvas.getContext("2d", {
        willReadFrequently: true,
      });

      function isHiddenInHierarchy(el: Element): boolean {
        if (el.closest('[aria-hidden="true"]')) return true;
        let cur: Element | null = el;
        while (cur) {
          const cs = window.getComputedStyle(cur);
          if (
            cs.display === "none" ||
            cs.visibility === "hidden" ||
            parseFloat(cs.opacity || "1") === 0
          ) {
            return true;
          }
          cur = cur.parentElement;
        }
        return false;
      }

      function parseCssColor(raw: string): Rgba | null {
        const trimmed = raw.trim();
        if (
          !trimmed ||
          trimmed === "transparent" ||
          trimmed === "rgba(0, 0, 0, 0)"
        ) {
          return { r: 0, g: 0, b: 0, a: 0 };
        }
        const m = trimmed.match(
          /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i
        );
        if (m) {
          return {
            r: Number(m[1]),
            g: Number(m[2]),
            b: Number(m[3]),
            a: m[4] === undefined ? 1 : Number(m[4]),
          };
        }
        if (typeof CSS !== "undefined" && !CSS.supports("color", trimmed)) {
          return null;
        }
        if (!colorCtx) return null;
        colorCtx.clearRect(0, 0, 1, 1);
        colorCtx.fillStyle = "rgba(0,0,0,0)";
        colorCtx.fillStyle = trimmed;
        colorCtx.fillRect(0, 0, 1, 1);
        const data = colorCtx.getImageData(0, 0, 1, 1).data;
        return {
          r: data[0],
          g: data[1],
          b: data[2],
          a: data[3] / 255,
        };
      }

      function splitTopLevelCommas(input: string): string[] {
        const parts: string[] = [];
        let depth = 0;
        let start = 0;
        for (let i = 0; i < input.length; i++) {
          const ch = input[i];
          if (ch === "(") depth++;
          else if (ch === ")" && depth > 0) depth--;
          else if (ch === "," && depth === 0) {
            parts.push(input.slice(start, i).trim());
            start = i + 1;
          }
        }
        const tail = input.slice(start).trim();
        if (tail) parts.push(tail);
        return parts;
      }

      function extractLeadingColorToken(arg: string): string {
        const trimmed = arg.trim();
        const fnMatch = trimmed.match(/^[a-zA-Z-]+\(/);
        if (fnMatch) {
          let depth = 0;
          for (let i = fnMatch[0].length - 1; i < trimmed.length; i++) {
            if (trimmed[i] === "(") depth++;
            else if (trimmed[i] === ")") {
              depth--;
              if (depth === 0) {
                return trimmed.slice(0, i + 1);
              }
            }
          }
        }
        return trimmed.split(/\s+/)[0] ?? "";
      }

      /**
       * Parses all gradient layers in `backgroundImage` (returned bottom-to-top,
       * matching CSS painting order where the first listed image sits on top).
       */
      function parseGradientLayers(raw: string): Rgba[][] {
        if (!raw || raw === "none") return [];
        const layers: Rgba[][] = [];
        const regex = /(?:repeating-)?(?:linear|radial|conic)-gradient\(/gi;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(raw)) !== null) {
          const openIdx = match.index + match[0].length - 1;
          let depth = 0;
          let closeIdx = -1;
          for (let i = openIdx; i < raw.length; i++) {
            if (raw[i] === "(") depth++;
            else if (raw[i] === ")") {
              depth--;
              if (depth === 0) {
                closeIdx = i;
                break;
              }
            }
          }
          if (closeIdx === -1) continue;
          const inner = raw.slice(openIdx + 1, closeIdx);
          const args = splitTopLevelCommas(inner);
          const stops: Rgba[] = [];
          for (const arg of args) {
            const token = extractLeadingColorToken(arg);
            if (!token) continue;
            const parsed = parseCssColor(token);
            if (parsed) {
              stops.push(parsed);
            }
          }
          if (stops.length > 0) {
            layers.push(stops);
          }
          regex.lastIndex = closeIdx + 1;
        }
        // Reverse so layers are ordered bottom-to-top for sequential compositing
        return layers.reverse();
      }

      function composite(fg: Rgba, bg: Rgb): Rgb {
        const a = fg.a;
        return {
          r: fg.r * a + bg.r * (1 - a),
          g: fg.g * a + bg.g * (1 - a),
          b: fg.b * a + bg.b * (1 - a),
        };
      }

      function relLuminance(c: Rgb): number {
        const toLinear = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return (
          0.2126 * toLinear(c.r) +
          0.7152 * toLinear(c.g) +
          0.0722 * toLinear(c.b)
        );
      }

      function contrastRatio(c1: Rgb, c2: Rgb): number {
        const l1 = relLuminance(c1);
        const l2 = relLuminance(c2);
        const lighter = Math.max(l1, l2);
        const darker = Math.min(l1, l2);
        return (lighter + 0.05) / (darker + 0.05);
      }

      const isDark = document.documentElement.classList.contains("dark");
      const rootFallback: Rgb = isDark
        ? { r: 9, g: 9, b: 11 }
        : { r: 247, g: 247, b: 249 };

      function dedupeStops(stops: Rgba[]): Rgba[] {
        const seen = new Set<string>();
        const out: Rgba[] = [];
        for (const s of stops) {
          const key = `${Math.round(s.r)},${Math.round(s.g)},${Math.round(s.b)},${s.a.toFixed(2)}`;
          if (!seen.has(key)) {
            seen.add(key);
            out.push(s);
          }
        }
        return out;
      }

      function resolveEffectiveBgs(el: Element): Rgb[] {
        // Each layer is a list of candidate colors (1 for solid backgroundColor, N for gradient stops)
        // Ordered bottom-to-top
        const stack: Rgba[][] = [];
        let cur: Element | null = el;
        while (cur) {
          const cs = window.getComputedStyle(cur);
          const bg = parseCssColor(cs.backgroundColor);
          const gradLayers = parseGradientLayers(cs.backgroundImage);

          // Within the same element, backgroundImage is painted ON TOP OF backgroundColor.
          // So push gradient layers in reverse top-to-bottom order? Wait: `stack.unshift` prepends,
          // so to put backgroundColor BELOW gradLayers in `stack`:
          // unshift gradLayers from top-most to bottom-most, then unshift backgroundColor!
          let elementFullyOpaque = false;
          for (let i = gradLayers.length - 1; i >= 0; i--) {
            const stops = dedupeStops(gradLayers[i]);
            if (stops.some((s) => s.a > 0)) {
              stack.unshift(stops);
              if (stops.every((s) => s.a >= 0.99)) {
                elementFullyOpaque = true;
              }
            }
          }
          if (bg && bg.a > 0) {
            stack.unshift([bg]);
            if (bg.a >= 0.99) {
              elementFullyOpaque = true;
            }
          }

          if (elementFullyOpaque) break;
          cur = cur.parentElement;
        }

        let candidates: Rgb[] = [rootFallback];
        for (const layerStops of stack) {
          const nextCandidates: Rgb[] = [];
          const seenRgb = new Set<string>();
          for (const base of candidates) {
            for (const stop of layerStops) {
              const c = stop.a >= 0.99 ? { r: stop.r, g: stop.g, b: stop.b } : composite(stop, base);
              const key = `${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)}`;
              if (!seenRgb.has(key)) {
                seenRgb.add(key);
                nextCandidates.push(c);
                if (nextCandidates.length >= 24) break;
              }
            }
            if (nextCandidates.length >= 24) break;
          }
          if (nextCandidates.length > 0) {
            candidates = nextCandidates;
          }
        }
        return candidates;
      }

      const violations: ContrastViolation[] = [];
      const candidates = document.querySelectorAll(
        "h1, h2, h3, h4, h5, h6, p, span, a, button, label, td, th, li, strong, small, code, dt, dd, em, b, kbd, summary, div"
      );

      for (const el of Array.from(candidates)) {
        if (isHiddenInHierarchy(el)) continue;
        const directText = Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent?.trim() ?? "")
          .join(" ")
          .trim();
        if (!directText) continue;

        const rect = el.getBoundingClientRect();
        if (
          rect.width <= 0 ||
          rect.height <= 0 ||
          rect.right <= 0 ||
          rect.left >= window.innerWidth
        ) {
          continue;
        }
        if (rect.width <= 1 && rect.height <= 1) continue;

        const style = window.getComputedStyle(el);
        const fgRaw = parseCssColor(style.color);
        if (!fgRaw || fgRaw.a === 0) continue;

        const candidateBgs = resolveEffectiveBgs(el);
        let worstRatio = Infinity;
        let worstFg: Rgb = fgRaw;
        let worstBg: Rgb = candidateBgs[0] ?? rootFallback;

        for (const bg of candidateBgs) {
          const fg = fgRaw.a < 1 ? composite(fgRaw, bg) : fgRaw;
          const ratio = contrastRatio(fg, bg);
          if (ratio < worstRatio) {
            worstRatio = ratio;
            worstFg = fg;
            worstBg = bg;
          }
        }

        const fontSize = parseFloat(style.fontSize || "14");
        const fontWeight = parseInt(style.fontWeight || "400", 10);
        const isLarge =
          fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        const required = isLarge ? largeMin : normalMin;

        if (worstRatio < required) {
          violations.push({
            tag: el.tagName.toLowerCase(),
            text: directText.slice(0, 50),
            ratio: Math.round(worstRatio * 100) / 100,
            required,
            fg: `rgb(${Math.round(worstFg.r)},${Math.round(worstFg.g)},${Math.round(worstFg.b)})`,
            bg: `rgb(${Math.round(worstBg.r)},${Math.round(worstBg.g)},${Math.round(worstBg.b)})`,
          });
        }
      }
      return violations;
    },
    {
      normalMin: UI_THRESHOLDS.MIN_WCAG_AA_NORMAL_CONTRAST,
      largeMin: UI_THRESHOLDS.MIN_WCAG_AA_LARGE_CONTRAST,
    }
  );
}

export interface Rose600CtaViolation {
  tag: string;
  text: string;
  className: string;
  backgroundColor: string;
}

const DANGER_TEXT_REGEX =
  /supprimer|delete|réinitialiser|confirmer|danger|révoquer|bloqué|conflit|annuler la suppression/i;

export async function auditNoNonDangerRose600Ctas(
  page: Page
): Promise<Rose600CtaViolation[]> {
  const candidates = await page.evaluate(() => {
    const colorCanvas = document.createElement("canvas");
    colorCanvas.width = 1;
    colorCanvas.height = 1;
    const colorCtx = colorCanvas.getContext("2d", {
      willReadFrequently: true,
    });

    function isHiddenInHierarchy(el: Element): boolean {
      let cur: Element | null = el;
      while (cur) {
        const cs = window.getComputedStyle(cur);
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          parseFloat(cs.opacity || "1") === 0
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    }

    function isComputedRose600(bgColor: string): boolean {
      if (!bgColor || bgColor === "transparent" || bgColor === "rgba(0, 0, 0, 0)") {
        return false;
      }
      if (!colorCtx) return bgColor === "rgb(225, 29, 72)" || bgColor === "rgb(236, 0, 63)";
      colorCtx.clearRect(0, 0, 1, 1);
      colorCtx.fillStyle = "rgba(0,0,0,0)";
      colorCtx.fillStyle = bgColor;
      colorCtx.fillRect(0, 0, 1, 1);
      const data = colorCtx.getImageData(0, 0, 1, 1).data;
      if (data[3] < 250) return false;
      // Match sRGB #e11d48 (225, 29, 72) AND Tailwind v4 oklch(0.586 0.253 17.585) / lab(49.1882 81.577 36.0311) sRGB-clamped (236, 0, 63)
      const matchesSrgbRose600 =
        Math.abs(data[0] - 225) <= 2 &&
        Math.abs(data[1] - 29) <= 2 &&
        Math.abs(data[2] - 72) <= 2;
      const matchesTailwindV4Rose600 =
        Math.abs(data[0] - 236) <= 3 &&
        Math.abs(data[1] - 0) <= 3 &&
        Math.abs(data[2] - 63) <= 3;
      return matchesSrgbRose600 || matchesTailwindV4Rose600;
    }

    function hasActiveRose600Class(className: string, isDark: boolean): boolean {
      const tokens = className.trim().split(/\s+/).filter(Boolean);
      const viewportWidth = window.innerWidth;
      const breakpoints: Record<string, number> = {
        sm: 640,
        md: 768,
        lg: 1024,
        xl: 1280,
        "2xl": 1536,
      };
      const interactivePrefixes = [
        "hover",
        "focus",
        "focus-visible",
        "focus-within",
        "active",
        "visited",
        "disabled",
        "open",
        "checked",
        "selected",
      ];
      for (const token of tokens) {
        const parts = token.split(":");
        const baseUtility = parts[parts.length - 1] ?? "";
        if (
          baseUtility !== "bg-rose-600" &&
          baseUtility !== "!bg-rose-600" &&
          baseUtility !== "bg-rose-600!"
        ) {
          continue;
        }
        const prefixes = parts.slice(0, -1);
        const hasInactivePrefix = prefixes.some((prefix) => {
          if (prefix === "dark") return !isDark;
          if (prefix in breakpoints) return viewportWidth < breakpoints[prefix];
          if (interactivePrefixes.includes(prefix)) return true;
          if (
            prefix.startsWith("group-") ||
            prefix.startsWith("peer-") ||
            prefix.startsWith("aria-") ||
            prefix.startsWith("data-")
          ) {
            return true;
          }
          return false;
        });
        if (!hasInactivePrefix) {
          return true;
        }
      }
      return false;
    }

    const isDark = document.documentElement.classList.contains("dark");
    const items: Rose600CtaViolation[] = [];
    const els = document.querySelectorAll("button, a[href]");
    for (const el of Array.from(els)) {
      if (isHiddenInHierarchy(el)) continue;
      const rect = el.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        rect.right <= 0 ||
        rect.left >= window.innerWidth
      ) {
        continue;
      }

      const style = window.getComputedStyle(el);
      const bg = style.backgroundColor;
      const className =
        typeof el.className === "string" ? el.className : "";

      const computedRose = isComputedRose600(bg);
      const classRose = hasActiveRose600Class(className, isDark);
      // If inline/computed backgroundColor is an explicit non-rose opaque color, classRose alone shouldn't override it
      const hasOpaqueNonRoseBg =
        bg &&
        bg !== "transparent" &&
        bg !== "rgba(0, 0, 0, 0)" &&
        !computedRose;

      if (computedRose || (classRose && !hasOpaqueNonRoseBg)) {
        items.push({
          tag: el.tagName.toLowerCase(),
          text: (el.getAttribute("aria-label") || el.textContent || "").trim(),
          className,
          backgroundColor: bg,
        });
      }
    }
    return items;
  });

  return candidates.filter((item) => !DANGER_TEXT_REGEX.test(item.text));
}

export async function auditTabularNumsOnFinancialCells(
  page: Page
): Promise<Array<{ text: string; fontVariantNumeric: string }>> {
  return page.evaluate(() => {
    function isHiddenInHierarchy(el: Element): boolean {
      let cur: Element | null = el;
      while (cur) {
        const cs = window.getComputedStyle(cur);
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          parseFloat(cs.opacity || "1") === 0
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    }

    const hasFinancialValue = (text: string) =>
      /\d/.test(text) && /[€%]/.test(text);

    const violations: Array<{ text: string; fontVariantNumeric: string }> = [];
    const checked = new Set<Element>();
    const roots = document.querySelectorAll(
      '[data-testid*="kpi"], [data-testid*="budget"], td, .tabular-nums'
    );

    for (const root of Array.from(roots)) {
      const candidates = [root, ...Array.from(root.querySelectorAll("*"))];
      for (const el of candidates) {
        if (checked.has(el)) continue;
        const text = el.textContent?.trim() ?? "";
        if (!hasFinancialValue(text)) continue;

        // Defer to any descendant that itself contains the full numeric financial expression
        const hasMoreSpecificChild = Array.from(el.querySelectorAll("*")).some(
          (child) => hasFinancialValue(child.textContent?.trim() ?? "")
        );
        if (hasMoreSpecificChild) continue;

        // If digits live inside a child span (e.g. `<td><span class="tabular-nums">1 000</span> €</td>`),
        // evaluate that digit-bearing child rather than the outer cell wrapper.
        const directText = Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent?.trim() ?? "")
          .join(" ");
        let target: Element = el;
        if (!/\d/.test(directText)) {
          const descendants = Array.from(el.querySelectorAll("*"));
          const leafDigitChild =
            descendants.find((c) =>
              Array.from(c.childNodes).some(
                (n) =>
                  n.nodeType === Node.TEXT_NODE &&
                  /\d/.test(n.textContent ?? "")
              )
            ) ?? descendants.find((c) => /\d/.test(c.textContent ?? ""));
          if (leafDigitChild) target = leafDigitChild;
        }

        if (checked.has(target)) continue;
        checked.add(el);
        checked.add(target);

        if (isHiddenInHierarchy(target)) continue;
        const rect = target.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;

        const style = window.getComputedStyle(target);
        if (!style.fontVariantNumeric.includes("tabular-nums")) {
          violations.push({
            text: (target.textContent?.trim() || text).slice(0, 50),
            fontVariantNumeric: style.fontVariantNumeric,
          });
        }
      }
    }
    return violations;
  });
}
