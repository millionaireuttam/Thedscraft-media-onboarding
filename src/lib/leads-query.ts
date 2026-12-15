import "server-only";
import { C, db } from "./firebase/admin";

/** Leads received between two IST dates, newest first, optionally for one client. */
export function leadsQuery(from: string, to: string, clientId: string | null) {
  let q: FirebaseFirestore.Query = db().collection(C.leads);
  if (clientId) q = q.where("client_id", "==", clientId);
  return q
    .where("created_time", ">=", new Date(`${from}T00:00:00+05:30`).toISOString())
    .where("created_time", "<=", new Date(`${to}T23:59:59.999+05:30`).toISOString())
    .orderBy("created_time", "desc");
}
