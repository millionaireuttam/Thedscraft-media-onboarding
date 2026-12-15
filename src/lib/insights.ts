import "server-only";
import { cacheLife } from "next/cache";
import type { CurrentUser } from "./dal";
import { C, db, rows } from "./firebase/admin";
import { graphGetAll } from "./meta/graph";
import { extractMetrics, INSIGHTS_FIELDS, type InsightsRow } from "./meta/metrics";
import type { AdAccount } from "./meta/sync";
import { tokenForConnection } from "./meta/tokens";

export type Metrics = { spend: number | null; leads: number | null; cpl: number | null };
export type AccountTotals = Metrics & { accountId: string; accountName: string };
export type CampaignRow = Metrics & { campaignId: string; campaignName: string; accountName: string };
export type DailyPoint = { date: string; spend: number; leads: number };

export type RangeResult = {
  source: "meta" | "stored";
  total: Metrics & { blended: boolean };
  accounts: AccountTotals[];
  campaigns: CampaignRow[];
};

export type AccountRef = { id: string; name: string; connection_id: string };

/**
 * Asks Meta for the range's spend, leads and CPL directly (per account and per
 * campaign), so range CPL matches Ads Manager rather than being derived from
 * daily rows. Callers must have authorised the account list.
 */
export async function fetchRangeFromMeta(accounts: AccountRef[], from: string, to: string): Promise<RangeResult> {
  const accountTotals: AccountTotals[] = [];
  const campaigns: CampaignRow[] = [];
  const tokens = new Map<string, string>();

  for (const acc of accounts) {
    let token = tokens.get(acc.connection_id);
    if (!token) {
      token = await tokenForConnection(acc.connection_id);
      tokens.set(acc.connection_id, token);
    }
    const params = { time_range: { since: from, until: to }, fields: INSIGHTS_FIELDS, limit: 500 };
    const [accRows, campRows] = await Promise.all([
      graphGetAll<InsightsRow>(`${acc.id}/insights`, token, { ...params, level: "account" }),
      graphGetAll<InsightsRow>(`${acc.id}/insights`, token, { ...params, level: "campaign" }),
    ]);
    const m = accRows[0] ? extractMetrics(accRows[0]) : { spend: 0, leads: 0, cpl: null };
    accountTotals.push({ accountId: acc.id, accountName: acc.name, spend: m.spend, leads: m.leads, cpl: m.cpl });
    for (const row of campRows) {
      const c = extractMetrics(row);
      campaigns.push({
        campaignId: row.campaign_id!,
        campaignName: row.campaign_name ?? row.campaign_id!,
        accountName: acc.name,
        spend: c.spend,
        leads: c.leads,
        cpl: c.cpl,
      });
    }
  }
  return { source: "meta", total: combine(accountTotals), accounts: accountTotals, campaigns: sortCampaigns(campaigns) };
}

/**
 * One ad account: Meta's CPL as-is. Several accounts: Meta can't report a
 * cross-account CPL, so the headline is spend ÷ leads of Meta's own totals and
 * is flagged as blended in the UI. Per-account CPLs are always Meta's.
 */
function combine(list: Metrics[]): Metrics & { blended: boolean } {
  if (list.length === 1) return { ...list[0], blended: false };
  const spend = list.reduce((s, r) => s + (r.spend ?? 0), 0);
  const leads = list.reduce((s, r) => s + (r.leads ?? 0), 0);
  return { spend, leads, cpl: leads > 0 ? Math.round((spend / leads) * 100) / 100 : null, blended: list.length > 1 };
}

function sortCampaigns(list: CampaignRow[]) {
  return list.filter((r) => (r.spend ?? 0) > 0 || (r.leads ?? 0) > 0).sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0));
}

// Cached for 15 minutes per (accounts, range): data only changes hourly and this
// keeps dashboard views from using up Meta's rate limit.
async function cachedRange(accounts: AccountRef[], from: string, to: string): Promise<RangeResult> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
  return fetchRangeFromMeta(accounts, from, to);
}

export type StoredRow = {
  level: string;
  object_id: string;
  date: string;
  ad_account_id: string;
  campaign_name: string | null;
  spend: number | null;
  leads: number | null;
};

/** Stored daily rows for the given accounts and levels. */
export async function storedRows(accountIds: string[], levels: string[], from: string, to: string): Promise<StoredRow[]> {
  const out: StoredRow[] = [];
  for (const id of accountIds) {
    for (const level of levels) {
      const snap = await db()
        .collection(C.insights)
        .where("ad_account_id", "==", id)
        .where("level", "==", level)
        .where("date", ">=", from)
        .where("date", "<=", to)
        .select("level", "object_id", "date", "ad_account_id", "campaign_name", "spend", "leads")
        .get();
      out.push(...(snap.docs.map((d) => d.data()) as StoredRow[]));
    }
  }
  return out;
}

export function dailySeries(list: StoredRow[]): DailyPoint[] {
  const map = new Map<string, DailyPoint>();
  for (const r of list) {
    if (r.level !== "account") continue;
    const p = map.get(r.date) ?? { date: r.date, spend: 0, leads: 0 };
    p.spend += Number(r.spend ?? 0);
    p.leads += Number(r.leads ?? 0);
    map.set(r.date, p);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** If Meta can't be reached, fall back to the stored daily rows (no range CPL). */
function rangeFromStored(list: StoredRow[], accounts: AccountRef[]): RangeResult {
  const byAccount = new Map<string, Metrics>();
  const byCampaign = new Map<string, CampaignRow>();
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  for (const r of list) {
    let target: Metrics;
    if (r.level === "account") {
      target = byAccount.get(r.ad_account_id) ?? { spend: 0, leads: 0, cpl: null };
      byAccount.set(r.ad_account_id, target);
    } else {
      target = byCampaign.get(r.object_id) ?? {
        campaignId: r.object_id,
        campaignName: r.campaign_name ?? r.object_id,
        accountName: names.get(r.ad_account_id) ?? r.ad_account_id,
        spend: 0,
        leads: 0,
        cpl: null,
      };
      byCampaign.set(r.object_id, target as CampaignRow);
    }
    target.spend = (target.spend ?? 0) + Number(r.spend ?? 0);
    target.leads = (target.leads ?? 0) + Number(r.leads ?? 0);
  }
  const accountTotals = accounts.map((a) => ({
    accountId: a.id,
    accountName: a.name,
    ...(byAccount.get(a.id) ?? { spend: 0, leads: 0 }),
    cpl: null,
  }));
  const total = combine(accountTotals);
  return {
    source: "stored",
    total: { ...total, cpl: accountTotals.length === 1 ? null : total.cpl, blended: true },
    accounts: accountTotals,
    campaigns: sortCampaigns([...byCampaign.values()]),
  };
}

/** Active, client-assigned ad accounts, limited to one client when given. */
export async function accountsFor(clientId: string | null) {
  let q: FirebaseFirestore.Query = db().collection(C.accounts).where("active", "==", true);
  if (clientId) q = q.where("client_id", "==", clientId);
  return rows<Omit<AdAccount, "id">>(await q.get())
    .filter((a) => a.client_id)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type Dashboard = {
  accounts: Array<{ id: string; name: string; last_synced_at: string | null; last_error: string | null }>;
  daily: DailyPoint[];
  range: RangeResult;
  rangeError: string | null;
};

/** Everything on the dashboard. Client users are always pinned to their own client. */
export async function getDashboard(user: CurrentUser, clientId: string | null, from: string, to: string): Promise<Dashboard> {
  const effectiveClient = user.role === "client" ? user.clientId : clientId;
  if (user.role === "client" && !effectiveClient) throw new Error("Client user without a client");
  const accs = await accountsFor(effectiveClient);
  const stored = await storedRows(
    accs.map((a) => a.id),
    ["account", "campaign"],
    from,
    to,
  );

  const refs = accs.map(({ id, name, connection_id }) => ({ id, name, connection_id }));
  let range: RangeResult;
  let rangeError: string | null = null;
  if (!refs.length) {
    range = { source: "stored", total: { spend: null, leads: null, cpl: null, blended: false }, accounts: [], campaigns: [] };
  } else {
    try {
      range = await cachedRange(refs, from, to);
    } catch (e) {
      rangeError = e instanceof Error ? e.message : String(e);
      range = rangeFromStored(stored, refs);
    }
  }
  return {
    accounts: accs.map(({ id, name, last_synced_at, last_error }) => ({ id, name, last_synced_at, last_error })),
    daily: dailySeries(stored),
    range,
    rangeError,
  };
}
