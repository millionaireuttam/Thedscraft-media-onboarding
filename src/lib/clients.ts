import "server-only";
import type { CurrentUser } from "./dal";
import { C, db, rows } from "./firebase/admin";

export type Client = { name: string; report_frequency: "off" | "daily" | "weekly"; report_emails: string[]; created_at: string };

/** Clients the signed-in user may see: all for admin/sales, their own for client users. */
export async function listVisibleClients(user: CurrentUser) {
  if (user.role === "client") {
    if (!user.clientId) return [];
    const snap = await db().collection(C.clients).doc(user.clientId).get();
    return snap.exists ? [{ id: snap.id, name: (snap.data() as Client).name }] : [];
  }
  const all = rows<Client>(await db().collection(C.clients).get());
  return all.map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name));
}

export function pickParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
