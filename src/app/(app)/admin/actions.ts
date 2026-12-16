"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { encryptSecret } from "@/lib/crypto";
import { requireRole } from "@/lib/dal";
import { isIsoDate } from "@/lib/dates";
import { adminAuth, C, db, nowIso, updateWhere } from "@/lib/firebase/admin";
import type { Client } from "@/lib/clients";
import { listAdAccounts, listPages, subscribePageToLeads } from "@/lib/meta/oauth";
import { syncAllAccounts } from "@/lib/meta/sync";
import { tokenForConnection } from "@/lib/meta/tokens";
import { buildReport, emailReport, type Period } from "@/lib/reports";

// Every action re-checks the admin role on the server before touching data.

const emailList = (raw: string) =>
  raw
    .split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .filter((s) => z.email().safeParse(s).success);

const nullableId = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "");
  return s ? s : null;
};

const ROLES = ["admin", "sales", "client"] as const;
type Role = (typeof ROLES)[number];
const isRole = (r: string): r is Role => (ROLES as readonly string[]).includes(r);

async function clientExists(id: string | null) {
  return !!id && (await db().collection(C.clients).doc(id).get()).exists;
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

export async function saveClient(formData: FormData) {
  await requireRole("admin");
  const id = nullableId(formData.get("id"));
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const frequency = String(formData.get("report_frequency") ?? "weekly");
  const record = {
    name,
    report_frequency: (["off", "daily", "weekly"].includes(frequency) ? frequency : "weekly") as Client["report_frequency"],
    report_emails: emailList(String(formData.get("report_emails") ?? "")),
  };
  const col = db().collection(C.clients);
  if (id) await col.doc(id).update(record);
  else await col.add({ ...record, created_at: nowIso() });
  revalidatePath("/admin/clients");
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export async function inviteUser(formData: FormData) {
  await requireRole("admin");
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!email.success) redirect("/admin/users?error=Enter+a+valid+email");
  const role = String(formData.get("role"));
  if (!isRole(role)) redirect("/admin/users?error=Pick+a+role");
  const clientId = role === "client" ? nullableId(formData.get("client_id")) : null;
  if (role === "client" && !(await clientExists(clientId))) redirect("/admin/users?error=Client+users+need+a+client");

  const fullName = String(formData.get("full_name") ?? "").trim() || null;
  // Create (or find) the Firebase Auth user so the profile is keyed by their uid.
  let uid: string;
  try {
    uid = (await adminAuth().getUserByEmail(email.data)).uid;
  } catch {
    uid = (await adminAuth().createUser({ email: email.data, emailVerified: true, displayName: fullName ?? undefined })).uid;
  }
  const ref = db().collection(C.profiles).doc(uid);
  const prev = await ref.get();
  await ref.set(
    { email: email.data, full_name: fullName, role, client_id: clientId, ...(prev.exists ? {} : { created_at: nowIso() }) },
    { merge: true },
  );
  revalidatePath("/admin/users");
  redirect(`/admin/users?ok=${encodeURIComponent(`${email.data} can now sign in. They use Continue with Google, or Forgot password to set a password`)}`);
}

export async function updateUser(formData: FormData) {
  const me = await requireRole("admin");
  const id = String(formData.get("id"));
  const role = String(formData.get("role"));
  if (!isRole(role)) return;
  if (id === me.id && role !== "admin") redirect("/admin/users?error=You+can't+remove+your+own+admin+role");
  const clientId = role === "client" ? nullableId(formData.get("client_id")) : null;
  if (role === "client" && !(await clientExists(clientId))) redirect("/admin/users?error=Client+users+need+a+client");
  await db().collection(C.profiles).doc(id).update({ role, client_id: clientId });
  await adminAuth().revokeRefreshTokens(id).catch(() => undefined);
  revalidatePath("/admin/users");
}

export async function removeUser(formData: FormData) {
  const me = await requireRole("admin");
  const id = String(formData.get("id"));
  if (id === me.id) redirect("/admin/users?error=You+can't+remove+yourself");
  await db().collection(C.profiles).doc(id).delete();
  await adminAuth().deleteUser(id).catch(() => undefined);
  revalidatePath("/admin/users");
}

// ---------------------------------------------------------------------------
// Meta: accounts and Pages
// ---------------------------------------------------------------------------

/** Saves the ad accounts and Pages an admin ticked after connecting Meta, then starts the 90-day backfill. */
export async function saveMetaSelection(formData: FormData) {
  await requireRole("admin");
  const connectionId = String(formData.get("connection_id"));
  const token = await tokenForConnection(connectionId);

  // Re-read from Meta so names, timezones and Page tokens never pass through the browser.
  const [accounts, pages] = await Promise.all([listAdAccounts(token), listPages(token)]);
  const pickedAccounts = new Set(formData.getAll("account").map(String));
  const pickedPages = new Set(formData.getAll("page").map(String));

  const accCol = db().collection(C.accounts);
  const picked = accounts.filter((a) => pickedAccounts.has(a.id));
  for (const a of picked) {
    const ref = accCol.doc(a.id);
    const prev = await ref.get();
    await ref.set(
      {
        name: a.name,
        currency: a.currency,
        timezone_name: a.timezone_name || "Asia/Kolkata",
        connection_id: connectionId,
        client_id: nullableId(formData.get(`client:${a.id}`)),
        active: true,
        ...(prev.exists ? {} : { backfilled_at: null, last_synced_at: null, last_error: null, created_at: nowIso() }),
      },
      { merge: true },
    );
  }

  const pageErrors: string[] = [];
  for (const p of pages.filter((p) => pickedPages.has(p.id))) {
    let subscribed = false;
    let lastError: string | null = null;
    try {
      await subscribePageToLeads(p.id, p.access_token);
      subscribed = true;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      pageErrors.push(`${p.name}: ${lastError}`);
    }
    const clientId = nullableId(formData.get(`client:${p.id}`));
    await db().collection(C.pages).doc(p.id).set(
      {
        name: p.name,
        connection_id: connectionId,
        client_id: clientId,
        page_token_encrypted: encryptSecret(p.access_token),
        subscribed,
        last_error: lastError,
        created_at: nowIso(),
      },
      { merge: true },
    );
    await updateWhere(db().collection(C.leads).where("page_id", "==", p.id), { client_id: clientId });
  }

  const ids = picked.map((a) => a.id);
  if (ids.length) after(() => syncAllAccounts("backfill", ids).then(() => undefined));

  revalidatePath("/admin/meta");
  const msg = `Saved ${picked.length} ad account(s) and ${pickedPages.size} Page(s). Pulling the last 90 days now.`;
  redirect(
    `/admin/meta?ok=${encodeURIComponent(msg)}${pageErrors.length ? `&error=${encodeURIComponent(`Lead webhook not enabled for ${pageErrors.join("; ")}`)}` : ""}`,
  );
}

export async function updateAccount(formData: FormData) {
  await requireRole("admin");
  const id = String(formData.get("id"));
  await db()
    .collection(C.accounts)
    .doc(id)
    .update({ client_id: nullableId(formData.get("client_id")), active: formData.get("active") === "on" });
  revalidatePath("/admin/meta");
}

export async function updatePage(formData: FormData) {
  await requireRole("admin");
  const id = String(formData.get("id"));
  const clientId = nullableId(formData.get("client_id"));
  await db().collection(C.pages).doc(id).update({ client_id: clientId });
  await updateWhere(db().collection(C.leads).where("page_id", "==", id), { client_id: clientId });
  revalidatePath("/admin/meta");
}

export async function syncNow(formData: FormData) {
  await requireRole("admin");
  const accountId = nullableId(formData.get("account_id"));
  after(() => syncAllAccounts("manual", accountId ? [accountId] : undefined).then(() => undefined));
  redirect(`/admin/meta?ok=${encodeURIComponent("Sync started. Refresh in a minute to see the result.")}`);
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export async function generateReport(formData: FormData) {
  await requireRole("admin");
  const clientId = String(formData.get("client_id"));
  const period = (formData.get("period") === "daily" ? "daily" : "weekly") as Period;
  const start = String(formData.get("start"));
  const end = String(formData.get("end"));
  if (!isIsoDate(start) || !isIsoDate(end) || start > end) redirect("/reports?error=Pick+a+valid+date+range");

  let message: string;
  try {
    const built = await buildReport(clientId, period, start, end);
    message = "Report generated.";
    if (formData.get("email") === "on") {
      const client = (await db().collection(C.clients).doc(clientId).get()).data() as Client | undefined;
      const to = client?.report_emails ?? [];
      if (!to.length) message = "Report generated. This client has no report recipients set, so nothing was emailed.";
      else {
        const r = await emailReport(to, built, period, start, end);
        message =
          "sent" in r
            ? `Report generated and emailed to ${to.length} recipient(s).`
            : "Report generated. Email isn't set up yet (RESEND_API_KEY), so nothing was sent.";
      }
    }
  } catch (e) {
    redirect(`/reports?error=${encodeURIComponent(e instanceof Error ? e.message : "Report failed")}`);
  }
  revalidatePath("/reports");
  redirect(`/reports?ok=${encodeURIComponent(message)}`);
}
