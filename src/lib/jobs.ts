import "server-only";
import { alertAdmins } from "./email";
import { C, db, rows } from "./firebase/admin";
import { reconcilePageLeads, type MetaPageDoc } from "./meta/leads";
import { syncAllAccounts } from "./meta/sync";
import type { Connection } from "./meta/tokens";
import { sendDueReports } from "./reports";

// Shared by the Vercel cron routes and the built-in scheduler (src/instrumentation.ts).

async function reconcileLeads(hoursBack: number) {
  const since = Math.floor(Date.now() / 1000) - hoursBack * 3600;
  const pages = rows<MetaPageDoc>(await db().collection(C.pages).get()).filter((p) => p.client_id);
  const out: Record<string, number | string> = {};
  for (const page of pages) {
    const ref = db().collection(C.pages).doc(page.id);
    try {
      out[page.id] = await reconcilePageLeads(page.id, since);
      if (page.last_error) await ref.update({ last_error: null });
    } catch (e) {
      out[page.id] = e instanceof Error ? e.message : String(e);
      await ref.update({ last_error: String(out[page.id]) });
    }
  }
  return out;
}

/** Every hour: today + yesterday (account and campaign level), plus any new leads. */
export async function runHourly() {
  const insights = await syncAllAccounts("hourly");
  // Webhooks need a public URL; when running on a PC this catches leads within the hour.
  const leads = await reconcileLeads(3);
  return { insights, leads };
}

/** Every night: last 3 days at every level, a 3-day lead catch-up, and token-expiry warnings. */
export async function runNightly() {
  const insights = await syncAllAccounts("nightly");
  const leads = await reconcileLeads(72);
  const soon = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const conns = rows<Connection>(await db().collection(C.connections).where("status", "==", "active").get());
  for (const c of conns.filter((c) => c.token_expires_at && c.token_expires_at < soon)) {
    await alertAdmins(
      "Meta connection expires soon",
      `The Meta login for ${c.fb_user_name} expires on ${new Date(c.token_expires_at!).toDateString()}. Click Connect Meta again to renew it.`,
    );
  }
  return { insights, leads };
}

export async function runReports() {
  return sendDueReports();
}
