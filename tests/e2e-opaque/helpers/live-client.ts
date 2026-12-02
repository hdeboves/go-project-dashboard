/**
 * Opaque-Box Live HTTP Client for GO L'Intrus.
 * Uses Playwright's APIRequestContext against baseURL (zero /api/test-harness/* calls).
 */

import { expect, type APIRequestContext, type APIResponse } from "@playwright/test";
import {
  FORBIDDEN_SECRET_KEYS,
  UNMASKED_SECRET_VALUE_PATTERNS,
} from "./constants";

export interface ShellStatusPayload {
  projects: Array<{
    id: string;
    codeProjet: string;
    client: string;
    nomJeu: string;
    isSandbox?: boolean;
  }>;
  activeProjectId: string | null;
  activeProject: {
    id: string;
    codeProjet: string;
    client: string;
    nomJeu: string;
    isSandbox?: boolean;
  } | null;
  activeProjectAccess: {
    canView: boolean;
    canEdit: boolean;
    canManageMembers: boolean;
    accessRole: string | null;
  } | null;
  currentUser: {
    id: string;
    email: string;
    name: string;
    role: string;
  } | null;
  oauthConfigured: boolean;
  authRequired: boolean;
  googleConnected: boolean;
  googleEmail: string | null;
  geminiConfigured: boolean;
  sandboxMode: boolean;
  cpConflictCount: number;
  extDriftCount: number;
  pendingInvoicesCount: number;
  lateTasksCount: number;
}

export interface HttpJsonResult<T = unknown> {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  data: T | null;
  rawText: string;
}

async function parseApiResponse<T>(res: APIResponse): Promise<HttpJsonResult<T>> {
  const status = res.status();
  const ok = res.ok();
  const headers = res.headers();
  const rawText = await res.text();
  let data: T | null = null;
  if (rawText.trim().length > 0) {
    try {
      data = JSON.parse(rawText) as T;
    } catch {
      data = null;
    }
  }
  return { status, ok, headers, data, rawText };
}

export class LiveApiClient {
  constructor(private readonly request: APIRequestContext) {}

  async getJson<T = unknown>(path: string): Promise<HttpJsonResult<T>> {
    const res = await this.request.get(path);
    return parseApiResponse<T>(res);
  }

  async postJson<T = unknown>(
    path: string,
    body?: unknown,
    headers?: Record<string, string>
  ): Promise<HttpJsonResult<T>> {
    const res = await this.request.post(path, {
      data: body,
      headers,
    });
    return parseApiResponse<T>(res);
  }

  async patchJson<T = unknown>(
    path: string,
    body?: unknown
  ): Promise<HttpJsonResult<T>> {
    const res = await this.request.patch(path, {
      data: body,
    });
    return parseApiResponse<T>(res);
  }

  async getShellStatus(): Promise<HttpJsonResult<ShellStatusPayload>> {
    return this.getJson<ShellStatusPayload>("/api/shell/status");
  }

  async getAuthSession(): Promise<
    HttpJsonResult<{
      user: unknown;
      users: unknown[];
      oauthConfigured: boolean;
      authRequired: boolean;
    }>
  > {
    return this.getJson("/api/auth/session");
  }

  async getTemplates(): Promise<
    HttpJsonResult<{
      categories: Array<{ category: string; budgetLines: unknown[] }>;
      retroTasks: unknown[];
      weeklyTemplate: unknown;
    }>
  > {
    return this.getJson("/api/templates");
  }

  async getKrispWebhookHint(): Promise<
    HttpJsonResult<{ ok: boolean; service: string; hint: string }>
  > {
    return this.getJson("/api/integrations/krisp/webhook");
  }

  async getOAuthStartJson(): Promise<
    HttpJsonResult<{ authUrl?: string; error?: string }>
  > {
    return this.getJson("/api/auth/google/start?mode=json");
  }

  async getOAuthStartRedirect(): Promise<APIResponse> {
    return this.request.get("/api/auth/google/start", { maxRedirects: 0 });
  }

  async getSettings(): Promise<HttpJsonResult<Record<string, unknown>>> {
    return this.getJson("/api/settings");
  }
}

export function assertNoSecretLeakage(
  payload: unknown,
  pathLabel = "root"
): void {
  if (payload === null || payload === undefined) return;

  if (typeof payload === "string") {
    for (const pattern of UNMASKED_SECRET_VALUE_PATTERNS) {
      expect(
        pattern.test(payload.trim()),
        `Unmasked secret pattern ${pattern} leaked at ${pathLabel}`
      ).toBe(false);
    }
    return;
  }

  if (Array.isArray(payload)) {
    payload.forEach((item, idx) =>
      assertNoSecretLeakage(item, `${pathLabel}[${idx}]`)
    );
    return;
  }

  if (typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const [key, value] of Object.entries(obj)) {
      if (FORBIDDEN_SECRET_KEYS.includes(key)) {
        // /api/settings returns { configured, source, masked } object for geminiApiKey, never a raw secret string
        if (typeof value === "string" && value.trim().length > 0) {
          expect(
            value.includes("••••"),
            `Raw unmasked string secret exposed at ${pathLabel}.${key}`
          ).toBe(true);
        }
      }
      assertNoSecretLeakage(value, `${pathLabel}.${key}`);
    }
  }
}
