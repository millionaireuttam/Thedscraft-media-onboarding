import "server-only";
import { env } from "../env";
import { graphGet, graphGetAll, graphPost, graphUrl } from "./graph";

// Read access to ads, leads and Pages. pages_manage_metadata is what lets the app
// subscribe a Page to the leadgen webhook. business_management exposes client
// ad accounts shared through partner access.
export const META_SCOPES = [
  "ads_read",
  "leads_retrieval",
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_metadata",
  "pages_manage_ads",
  "business_management",
];

export function redirectUri() {
  return `${env.appUrl}/api/meta/callback`;
}

export function loginDialogUrl(state: string) {
  const url = new URL(`https://www.facebook.com/${env.metaGraphVersion}/dialog/oauth`);
  url.searchParams.set("client_id", env.metaAppId);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("state", state);
  // Facebook Login for Business uses a configuration (set up in the Meta app dashboard)
  // that holds the permissions; classic Facebook Login takes them as a scope list.
  if (env.metaLoginConfigId) url.searchParams.set("config_id", env.metaLoginConfigId);
  else url.searchParams.set("scope", META_SCOPES.join(","));
  url.searchParams.set("response_type", "code");
  return url.toString();
}

async function tokenRequest(params: Record<string, string>) {
  const url = new URL(graphUrl("oauth/access_token"));
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  // Server-to-server call to Meta, as documented; this URL is never logged or sent to a browser.
  const res = await fetch(url, { cache: "no-store" });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(json.error?.message ?? "Meta token exchange failed");
  return json as { access_token: string; expires_in?: number };
}

/** Code → short-lived token → long-lived (~60 day) user token. */
export async function exchangeCode(code: string) {
  const short = await tokenRequest({
    client_id: env.metaAppId,
    client_secret: env.metaAppSecret,
    redirect_uri: redirectUri(),
    code,
  });
  const long = await tokenRequest({
    grant_type: "fb_exchange_token",
    client_id: env.metaAppId,
    client_secret: env.metaAppSecret,
    fb_exchange_token: short.access_token,
  });
  return {
    token: long.access_token,
    expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000).toISOString() : null,
  };
}

export async function getMe(token: string) {
  return graphGet<{ id: string; name: string }>("me", token, { fields: "id,name" });
}

export type MetaAdAccount = { id: string; name: string; currency: string; timezone_name: string; account_status: number };
export type MetaPage = { id: string; name: string; access_token: string };

const ACCOUNT_FIELDS = "id,name,currency,timezone_name,account_status";

/** Own ad accounts plus client accounts shared to the user's businesses through partner access. */
export async function listAdAccounts(token: string): Promise<MetaAdAccount[]> {
  const byId = new Map<string, MetaAdAccount>();
  for (const a of await graphGetAll<MetaAdAccount>("me/adaccounts", token, { fields: ACCOUNT_FIELDS, limit: 200 })) {
    byId.set(a.id, a);
  }
  const businesses = await graphGetAll<{ id: string }>("me/businesses", token, { fields: "id", limit: 100 }).catch(
    () => [],
  );
  for (const b of businesses) {
    for (const edge of ["owned_ad_accounts", "client_ad_accounts"]) {
      const list = await graphGetAll<MetaAdAccount>(`${b.id}/${edge}`, token, {
        fields: ACCOUNT_FIELDS,
        limit: 200,
      }).catch(() => []);
      for (const a of list) byId.set(a.id, a);
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Pages with page access tokens (derived from a long-lived user token, these do not expire). */
export async function listPages(token: string): Promise<MetaPage[]> {
  const pages = await graphGetAll<MetaPage>("me/accounts", token, { fields: "id,name,access_token", limit: 200 });
  return pages.sort((a, b) => a.name.localeCompare(b.name));
}

export async function subscribePageToLeads(pageId: string, pageToken: string) {
  await graphPost(`${pageId}/subscribed_apps`, pageToken, { subscribed_fields: "leadgen" });
}
