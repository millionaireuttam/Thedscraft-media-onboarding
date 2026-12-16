import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { adminAuth, C, db } from "./firebase/admin";
import { SESSION_COOKIE } from "./session";

export type Role = "admin" | "sales" | "client";

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string | null;
  role: Role;
  clientId: string | null;
};

export type Profile = { email: string; full_name: string | null; role: Role; client_id: string | null; created_at: string };

// One lookup per request. Redirects to /login when the session is missing, expired or revoked.
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!cookie) redirect("/login");
  // Checking the session reads the clock (token expiry), so it must run per request, not at prerender.
  await connection();
  let uid: string;
  try {
    uid = (await adminAuth().verifySessionCookie(cookie, true)).uid;
  } catch {
    redirect("/login?error=expired");
  }
  const snap = await db().collection(C.profiles).doc(uid).get();
  if (!snap.exists) redirect("/login?error=no-profile");
  const p = snap.data() as Profile;
  return { id: uid, email: p.email, fullName: p.full_name, role: p.role, clientId: p.client_id };
});

export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!roles.includes(user.role)) redirect("/");
  return user;
}
