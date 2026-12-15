import "server-only";
import { createHmac } from "node:crypto";
import { env } from "../env";

export class MetaApiError extends Error {
  constructor(
    message: string,
    public code: number | undefined,
    public subcode: number | undefined,
    public status: number,
  ) {
    super(message);
  }
  /** Token expired, revoked or password changed: the admin has to reconnect. */
  get isAuthError() {
    return this.code === 190 || this.code === 102;
  }
  get isRateLimit() {
    return [4, 17, 32, 613, 80000, 80003, 80004].includes(this.code ?? -1);
  }
}

function appSecretProof(token: string) {
  return createHmac("sha256", env.metaAppSecret).update(token).digest("hex");
}

export function graphUrl(path: string) {
  return `https://graph.facebook.com/${env.metaGraphVersion}/${path.replace(/^\//, "")}`;
}

type Params = Record<string, string | number | boolean | undefined | object>;

export async function graphGet<T>(path: string, token: string, params: Params = {}): Promise<T> {
  const url = new URL(graphUrl(path));
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    url.searchParams.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  return request<T>(url, token, { method: "GET" });
}

export async function graphPost<T>(path: string, token: string, params: Params = {}): Promise<T> {
  const url = new URL(graphUrl(path));
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) body.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  return request<T>(url, token, { method: "POST", body });
}

async function request<T>(url: URL, token: string, init: RequestInit): Promise<T> {
  // Token goes in the header, never in a URL that might be logged.
  url.searchParams.set("appsecret_proof", appSecretProof(token));
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && !json.error) return json as T;

    const e = json.error ?? {};
    const err = new MetaApiError(e.message ?? `Meta API ${res.status}`, e.code, e.error_subcode, res.status);
    const transient = res.status >= 500 || e.is_transient === true;
    if (transient && attempt < 2) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    throw err;
  }
}

/** Follows paging.next until exhausted. */
export async function graphGetAll<T>(path: string, token: string, params: Params = {}): Promise<T[]> {
  type Page = { data: T[]; paging?: { cursors?: { after?: string }; next?: string } };
  const out: T[] = [];
  let after: string | undefined;
  do {
    const page = await graphGet<Page>(path, token, { ...params, after });
    out.push(...page.data);
    after = page.paging?.next ? page.paging.cursors?.after : undefined;
  } while (after);
  return out;
}

export function verifyWebhookSignature(rawBody: string, header: string | null): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", env.metaAppSecret).update(rawBody).digest("hex");
  const given = header.slice(7);
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
