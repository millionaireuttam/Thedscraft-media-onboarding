import "server-only";
import { addDays, chunkRange, todayIn } from "../dates";
import { alertAdmins } from "../email";
import { C, db, nowIso, rows, writeAll } from "../firebase/admin";
import { graphGetAll, MetaApiError } from "./graph";
import { extractMetrics, INSIGHTS_FIELDS, type InsightsRow } from "./metrics";
import { markConnectionError, markConnectionOk, tokenForConnection, type Connection } from "./tokens";

export const LEVELS = ["account", "campaign", "adset", "ad"] as const;
export type Level = (typeof LEVELS)[number];
export type SyncKind = "hourly" | "nightly" | "backfill" | "manual";

export type AdAccount = {
  id: string;
  name: string;
  currency: string | null;
  timezone_name: string;
  connection_id: string;
  client_id: string | null;
  active: boolean;
  backfilled_at: string | null;
  last_synced_at: string | null;
  last_error: string | null;
};

const BACKFILL_DAYS = 90;

// Hourly runs refresh account and campaign numbers (what the dashboard shows).
// Ad set and ad level are refreshed nightly, which keeps Firestore writes low.
const LEVELS_FOR: Record<SyncKind, readonly Level[]> = {
  hourly: ["account", "campaign"],
  manual: LEVELS,
  nightly: LEVELS,
  backfill: LEVELS,
};

function objectId(level: Level, accountId: string, row: InsightsRow): string {
  switch (level) {
    case "account":
      return accountId;
    case "campaign":
      return row.campaign_id!;
    case "adset":
      return row.adset_id!;
    case "ad":
      return row.ad_id!;
  }
}

/** Pulls daily spend/leads/CPL from Meta for one account and saves it, one document per object per day. */
async function pullRange(account: AdAccount, token: string, since: string, until: string, levels: readonly Level[]) {
  let written = 0;
  const col = db().collection(C.insights);
  for (const level of levels) {
    const windowDays = level === "ad" ? 7 : 31;
    for (const [s, u] of chunkRange(since, until, windowDays)) {
      const data = await graphGetAll<InsightsRow>(`${account.id}/insights`, token, {
        level,
        time_increment: 1,
        time_range: { since: s, until: u },
        fields: INSIGHTS_FIELDS,
        limit: 500,
      });
      const items = data.map((row) => {
        const m = extractMetrics(row);
        const oid = objectId(level, account.id, row);
        return {
          ref: col.doc(`${level}_${oid}_${row.date_start}`),
          merge: false,
          data: {
            level,
            object_id: oid,
            date: row.date_start,
            ad_account_id: account.id,
            campaign_id: row.campaign_id ?? null,
            campaign_name: row.campaign_name ?? null,
            adset_id: row.adset_id ?? null,
            adset_name: row.adset_name ?? null,
            ad_id: row.ad_id ?? null,
            ad_name: row.ad_name ?? null,
            spend: m.spend,
            leads: m.leads,
            cpl: m.cpl,
            actions: row.actions ?? null,
            cost_per_action_type: row.cost_per_action_type ?? null,
            synced_at: nowIso(),
          },
        };
      });
      await writeAll(items);
      written += items.length;
    }
  }
  return written;
}

function rangeFor(kind: SyncKind, account: AdAccount): [string, string] {
  const today = todayIn(account.timezone_name);
  if (kind === "backfill") return [addDays(today, -(BACKFILL_DAYS - 1)), today];
  if (kind === "nightly") return [addDays(today, -3), today]; // Meta revises recent days
  return [addDays(today, -1), today]; // yesterday covers the midnight boundary
}

export async function syncAccount(account: AdAccount, kind: SyncKind) {
  const effectiveKind: SyncKind = account.backfilled_at ? kind : "backfill";
  const [since, until] = rangeFor(effectiveKind, account);
  const runRef = await db()
    .collection(C.runs)
    .add({ kind: effectiveKind, ad_account_id: account.id, started_at: nowIso(), finished_at: null, status: "running", rows_written: 0, error: null });
  const accRef = db().collection(C.accounts).doc(account.id);

  try {
    const token = await tokenForConnection(account.connection_id);
    const written = await pullRange(account, token, since, until, LEVELS_FOR[effectiveKind]);
    const now = nowIso();
    await accRef.update({ last_synced_at: now, last_error: null, ...(effectiveKind === "backfill" ? { backfilled_at: now } : {}) });
    await markConnectionOk(account.connection_id);
    await runRef.update({ status: "ok", finished_at: now, rows_written: written });
    return { ok: true as const, written };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await runRef.update({ status: "error", finished_at: nowIso(), error: message });
    await accRef.update({ last_error: message });

    if (err instanceof MetaApiError && err.isAuthError) {
      await markConnectionError(account.connection_id, err);
    } else if (!account.last_error && !(err instanceof MetaApiError && err.isRateLimit)) {
      // Email once per failure streak; rate limits clear themselves next hour.
      await alertAdmins(`Sync failed for ${account.name}`, `Ad account ${account.name} (${account.id}): ${message}`);
    }
    return { ok: false as const, error: message };
  }
}

export async function syncAllAccounts(kind: SyncKind, onlyAccountIds?: string[]) {
  const [accSnap, connSnap] = await Promise.all([
    db().collection(C.accounts).where("active", "==", true).get(),
    db().collection(C.connections).get(),
  ]);
  const expired = new Set(rows<Connection>(connSnap).filter((c) => c.status === "expired").map((c) => c.id));
  const accounts = rows<Omit<AdAccount, "id">>(accSnap).filter(
    (a) => !expired.has(a.connection_id) && (!onlyAccountIds?.length || onlyAccountIds.includes(a.id)),
  );

  const results: Record<string, unknown> = {};
  for (const account of accounts) results[account.id] = await syncAccount(account, kind);
  return results;
}
