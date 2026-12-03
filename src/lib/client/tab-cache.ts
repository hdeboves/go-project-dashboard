"use client";

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const cacheStore = new Map<string, CacheEntry<unknown>>();
const inFlightStore = new Map<string, Promise<unknown>>();
const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes

export function getTabCache<T>(key: string, maxAgeMs = DEFAULT_MAX_AGE_MS): T | null {
  const entry = cacheStore.get(key);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    cacheStore.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setTabCache<T>(key: string, data: T): void {
  cacheStore.set(key, { data, updatedAt: Date.now() });
}

export function invalidateTabCachePrefix(prefix: string): void {
  for (const key of cacheStore.keys()) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
    }
  }
}

export function fetchWithDedup<T>(
  key: string,
  fetcher: () => Promise<T | null>
): Promise<T | null> {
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
 * Warms the in-memory SWR cache when the user hovers/focuses a sidebar tab,
 * so clicking the link renders immediately with zero spinner.
 */
export function prefetchTabData(href: string, projectId: string | null): void {
  if (!projectId) return;

  if (href === "/retroplanning") {
    const key = `retro:${projectId}`;
    if (getTabCache(key, 30_000)) return;
    void fetchWithDedup(key, () =>
      fetchJsonSafe(`/api/projects/${projectId}/retroplanning`)
    );
    return;
  }

  if (href === "/budget") {
    const key = `budget:${projectId}`;
    if (getTabCache(key, 30_000)) return;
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
    if (getTabCache(key, 30_000)) return;
    void fetchWithDedup(key, () =>
      fetchJsonSafe(`/api/projects/${projectId}/drive`)
    );
    return;
  }

  if (href === "/meetings") {
    const key = `meetings:${projectId}`;
    if (getTabCache(key, 30_000)) return;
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
    if (getTabCache(key, 30_000)) return;
    void fetchWithDedup(key, async () => {
      const [projectCal, globalCal] = await Promise.all([
        fetchJsonSafe(`/api/projects/${projectId}/calendar`),
        fetchJsonSafe(`/api/calendar/global`),
      ]);
      if (!projectCal) return null;
      return { projectCal, globalCal };
    });
  }
}
