import "server-only";
import { readFileSync } from "node:fs";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

// Server-side Firebase. Uses the service-account key, so it bypasses Firestore
// rules (which deny all browser access). Every caller checks the user's role first.

function credentials() {
  const json =
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    (process.env.FIREBASE_SERVICE_ACCOUNT_PATH ? readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, "utf8") : "");
  if (!json) {
    throw new Error(
      "Firebase service account missing. Download it from Firebase console → Project settings → Service accounts, save it as firebase-service-account.json in the app folder.",
    );
  }
  return cert(JSON.parse(json));
}

let firestore: Firestore | undefined;

function app(): App {
  return getApps()[0] ?? initializeApp({ credential: credentials() });
}

export function db(): Firestore {
  if (!firestore) {
    firestore = getFirestore(app());
    firestore.settings({ ignoreUndefinedProperties: true });
  }
  return firestore;
}

export function adminAuth() {
  return getAuth(app());
}

export const C = {
  clients: "clients",
  profiles: "profiles",
  connections: "meta_connections",
  accounts: "ad_accounts",
  pages: "meta_pages",
  insights: "insights_daily",
  leads: "leads",
  runs: "sync_runs",
  reports: "reports",
} as const;

export function nowIso() {
  return new Date().toISOString();
}

/** Snapshot → plain objects with `id`. */
export function rows<T>(snap: FirebaseFirestore.QuerySnapshot): Array<T & { id: string }> {
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
}

/** Writes many documents in batches of 400 (Firestore's limit is 500 per batch). */
export async function writeAll(items: Array<{ ref: FirebaseFirestore.DocumentReference; data: object; merge?: boolean }>) {
  for (let i = 0; i < items.length; i += 400) {
    const batch = db().batch();
    for (const it of items.slice(i, i + 400)) batch.set(it.ref, it.data, { merge: it.merge ?? true });
    await batch.commit();
  }
}

/** Updates every document matching a query (used when an account/Page moves to another client). */
export async function updateWhere(query: FirebaseFirestore.Query, data: object) {
  const snap = await query.select().get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db().batch();
    for (const d of snap.docs.slice(i, i + 400)) batch.update(d.ref, data);
    await batch.commit();
  }
}
