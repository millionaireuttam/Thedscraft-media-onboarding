import "server-only";
import { decryptSecret } from "../crypto";
import { alertAdmins } from "../email";
import { C, db, nowIso } from "../firebase/admin";
import { MetaApiError } from "./graph";

export type Connection = {
  fb_user_id: string;
  fb_user_name: string | null;
  access_token_encrypted: string;
  token_expires_at: string | null;
  status: "active" | "error" | "expired";
  last_error: string | null;
  connected_by: string | null;
  created_at: string;
  updated_at: string;
};

export async function tokenForConnection(connectionId: string): Promise<string> {
  const snap = await db().collection(C.connections).doc(connectionId).get();
  if (!snap.exists) throw new Error(`Meta connection ${connectionId} not found`);
  return decryptSecret((snap.data() as Connection).access_token_encrypted);
}

/** Marks a connection broken and emails admins, but only on the first failure. */
export async function markConnectionError(connectionId: string, err: unknown) {
  const expired = err instanceof MetaApiError && err.isAuthError;
  const message = err instanceof Error ? err.message : String(err);
  const ref = db().collection(C.connections).doc(connectionId);
  const prev = (await ref.get()).data() as Connection | undefined;
  await ref.update({ status: expired ? "expired" : "error", last_error: message, updated_at: nowIso() });
  if (prev?.status === "active") {
    await alertAdmins(
      expired ? "Meta connection stopped working" : "Meta connection error",
      `The Meta connection for ${prev.fb_user_name ?? "a Facebook user"} ${
        expired ? "has expired or was revoked. Reconnect Meta to resume syncing." : `returned an error: ${message}`
      }`,
    );
  }
}

export async function markConnectionOk(connectionId: string) {
  const ref = db().collection(C.connections).doc(connectionId);
  const prev = (await ref.get()).data() as Connection | undefined;
  if (prev && prev.status !== "active") await ref.update({ status: "active", last_error: null, updated_at: nowIso() });
}
