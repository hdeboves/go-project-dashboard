"use client";

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const STORAGE_PREFIX = "go-tab-cache-v1:";
const cacheStore = new Map<string, CacheEntry<unknown>>();
const inFlightStore = new Map<string, Promise<unknown>>();
const warmedProjects = new Set<string>();

const DEFAULT_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_FRESH_MS = 20 * 1000; // 20s skip-revalidation window for zero-lag tab bouncing

function readSessionEntry<T>(key: string): CacheEntry<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (
      parsed &&
      typeof parsed.updatedAt === "number" &&
      "data" in parsed
    ) {
      return parsed;
    }
  } catch {
    // ignore storage read/parse errors
  }
  return null;
}

function writeSessionEntry<T>(key: string, entry: CacheEntry<T>): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(entry);
    // Avoid storing huge payloads (> 350 KB) in sessionStorage; RAM cache still keeps them
    if (serialized.length > 350_000) return;
    window.sessionStorage.setItem(`${STORAGE_PREFIX}${key}`, serialized);
  } catch {
    // QuotaExceededError or private browsing: keep RAM cache only
  }
}

function removeSessionEntry(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
  } catch {
    // ignore
  }
}

export function getTabCache<T>(
  key: string,
  maxAgeMs = DEFAULT_MAX_AGE_MS
): T | null {
  let entry = cacheStore.get(key) as CacheEntry<T> | undefined;
  if (!entry) {
    const persisted = readSessionEntry<T>(key);
    if (persisted) {
      cacheStore.set(key, persisted);
      entry = persisted;
    }
  }
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    cacheStore.delete(key);
    removeSessionEntry(key);
    return null;
  }
  return entry.data;
}

export function isTabCacheFresh(
  key: string,
  freshMs = DEFAULT_FRESH_MS
): boolean {
  const entry = cacheStore.get(key) ?? readSessionEntry(key);
  if (!entry) return false;
  return Date.now() - entry.updatedAt <= freshMs;
}

export function setTabCache<T>(key: string, data: T): void {
  const entry: CacheEntry<T> = { data, updatedAt: Date.now() };
  cacheStore.set(key, entry);
  writeSessionEntry(key, entry);
}

export function invalidateTabCache(key: string): void {
  cacheStore.delete(key);
  removeSessionEntry(key);
}

export function invalidateTabCachePrefix(prefix: string): void {
  for (const key of Array.from(cacheStore.keys())) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
    }
  }
  if (typeof window !== "undefined") {
    try {
      const fullPrefix = `${STORAGE_PREFIX}${prefix}`;
      for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith(fullPrefix)) {
          window.sessionStorage.removeItem(k);
        }
      }
    } catch {
      // ignore
    }
  }
}

export function fetchWithDedup<T>(
  key: string,
  fetcher: () => Promise<T | null>,
  options?: { force?: boolean; freshMs?: number }
): Promise<T | null> {
  const force = options?.force ?? false;
  const freshMs = options?.freshMs ?? DEFAULT_FRESH_MS;

  if (!force && isTabCacheFresh(key, freshMs)) {
    const freshData = getTabCache<T>(key);
    if (freshData !== null) {
      return Promise.resolve(freshData);
    }
  }

  const existing = inFlightStore.get(key) as Promise<T | null> | undefined;
  if (existing) return existing;

  const promise = fetcher()
    .then((result) => {
      if (result !== null) {
        setTabCache(key, result);
      }
      return result;
    })
    .finally(() => {
      inFlightStore.delete(key);
    });

  inFlightStore.set(key, promise);
  return promise;
}

async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Warms the in-memory + sessionStorage SWR cache when the user hovers/focuses
 * a sidebar tab or during browser idle time, so switching tabs renders in 0ms.
 */
export function prefetchTabData(href: string, projectId: string | null): void {
  if (href === "/projects") {
    const key = "projects:mine";
    if (isTabCacheFresh(key, 60_000)) return;
    void fetchWithDedup(key, async () => {
      const [projPayload, usersPayload] = await Promise.all([
        fetchJsonSafe("/api/projects"),
        fetchJsonSafe<{ users?: unknown[] }>("/api/users"),
      ]);
      if (!projPayload) return null;
      return { projPayload, users: usersPayload?.users ?? [] };
    });
    return;
  }

  if (!projectId) return;

  if (href === "/retroplanning") {
    const key = `retro:${projectId}`;
    if (isTabCacheFresh(key, 60_000)) return;
    void fetchWithDedup(key, () =>
      fetchJsonSafe(`/api/projects/${projectId}/retroplanning`)
    );
    return;
  }

  if (href === "/budget") {
    const key = `budget:${projectId}`;
    if (isTabCacheFresh(key, 60_000)) return;
    void fetchWithDedup(key, async () => {
      const [budget, invoicesPayload, quotesPayload] = await Promise.all([
        fetchJsonSafe(`/api/projects/${projectId}/budget`),
        fetchJsonSafe<{ invoices?: unknown[] }>(`/api/projects/${projectId}/invoices`),
        fetchJsonSafe<{ quotes?: unknown[] }>(`/api/projects/${projectId}/quotes`),
      ]);
      if (!budget) return null;
      return {
        budget,
        invoices: invoicesPayload?.invoices ?? [],
        quotes: quotesPayload?.quotes ?? [],
      };
    });
    return;
  }

  if (href === "/drive") {
    const key = `drive:${projectId}`;
    if (isTabCacheFresh(key, 60_000)) return;
    void fetchWithDedup(key, () =>
      fetchJsonSafe(`/api/projects/${projectId}/drive`)
    );
    return;
  }

  if (href === "/meetings") {
    const key = `meetings:${projectId}`;
    if (isTabCacheFresh(key, 60_000)) return;
    void fetchWithDedup(key, async () => {
      const [meetingsPayload, krispConfig] = await Promise.all([
        fetchJsonSafe(`/api/projects/${projectId}/meetings`),
        fetchJsonSafe(`/api/integrations/krisp/config`),
      ]);
      if (!meetingsPayload) return null;
      return { meetingsPayload, krispConfig };
    });
    return;
  }

  if (href === "/calendar") {
    const key = `calendar:${projectId}`;
    if (isTabCacheFresh(key, 60_000)) return;
    void fetchWithDedup(key, async () => {
      const [projectCal, globalCal] = await Promise.all([
        fetchJsonSafe(`/api/projects/${projectId}/calendar`),
        fetchJsonSafe(`/api/calendar/global`),
      ]);
      if (!projectCal) return null;
      return { projectCal, globalCal };
    });
    return;
  }

  if (href === "/reporting") {
    const key = `reporting:${projectId}`;
    if (isTabCacheFresh(key, 60_000)) return;
    void fetchWithDedup(key, async () => {
      const [fort, inf, verb, drive, budget] = await Promise.all([
        fetchJsonSafe(`/api/projects/${projectId}/reporting/fortnite`),
        fetchJsonSafe(`/api/projects/${projectId}/reporting/influence`),
        fetchJsonSafe(`/api/projects/${projectId}/reporting/verbatims`),
        fetchJsonSafe(`/api/projects/${projectId}/drive`),
        fetchJsonSafe(`/api/projects/${projectId}/budget`),
      ]);
      return { fort, inf, verb, drive, budget };
    });
  }
}

/**
 * Quietly pre-warms the highest-traffic tabs for the active project once the
 * browser is idle, so even the FIRST click on any tab feels instantaneous.
 */
export function warmProjectTabs(projectId: string | null): void {
  if (!projectId || typeof window === "undefined") return;
  if (warmedProjects.has(projectId)) return;
  warmedProjects.add(projectId);

  const runWarmup = () => {
    prefetchTabData("/retroplanning", projectId);
    prefetchTabData("/budget", projectId);
    prefetchTabData("/drive", projectId);
    prefetchTabData("/meetings", projectId);
    prefetchTabData("/projects", projectId);
  };

  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
  };
  if (typeof w.requestIdleCallback === "function") {
    w.requestIdleCallback(runWarmup, { timeout: 1500 });
  } else {
    window.setTimeout(runWarmup, 400);
  }
}
