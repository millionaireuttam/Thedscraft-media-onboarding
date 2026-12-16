import { cookies } from "next/headers";
import { adminAuth, C, db, nowIso } from "@/lib/firebase/admin";
import { env } from "@/lib/env";
import { SESSION_COOKIE, SESSION_DAYS } from "@/lib/session";

// Exchanges the Firebase ID token (Google or email/password sign-in) for an httpOnly session cookie.
// Only people an admin has added (or BOOTSTRAP_ADMIN_EMAILS) get a session.
export async function POST(request: Request) {
  const { idToken } = (await request.json().catch(() => ({}))) as { idToken?: string };
  if (!idToken) return Response.json({ error: "Missing token" }, { status: 400 });

  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(idToken, true);
  } catch {
    return Response.json({ error: "Sign-in link is invalid or expired" }, { status: 401 });
  }
  // Must be a fresh sign-in (last 5 minutes).
  if (Date.now() / 1000 - decoded.auth_time > 300) {
    return Response.json({ error: "Sign in again" }, { status: 401 });
  }
  // Unverified addresses could belong to anyone, so they never get access (and can't claim an admin email).
  if (!decoded.email || !decoded.email_verified) {
    return Response.json({ error: "Verify your email address first, then sign in again." }, { status: 403 });
  }
  const email = decoded.email.toLowerCase();
  const profiles = db().collection(C.profiles);
  let profile = await profiles.doc(decoded.uid).get();

  if (!profile.exists) {
    // An admin may have added this email before the person ever signed in.
    const pending = await profiles.where("email", "==", email).limit(1).get();
    const invite = pending.docs[0];
    if (invite) {
      await profiles.doc(decoded.uid).set({ ...invite.data(), email });
      if (invite.id !== decoded.uid) await invite.ref.delete();
    } else if (env.bootstrapAdminEmails.includes(email)) {
      await profiles.doc(decoded.uid).set({ email, full_name: null, role: "admin", client_id: null, created_at: nowIso() });
    } else {
      await adminAuth().deleteUser(decoded.uid).catch(() => undefined);
      return Response.json({ error: "This email doesn't have access. Ask an admin to add you." }, { status: 403 });
    }
    profile = await profiles.doc(decoded.uid).get();
  }

  const expiresIn = SESSION_DAYS * 86_400_000;
  const sessionCookie = await adminAuth().createSessionCookie(idToken, { expiresIn });
  (await cookies()).set(SESSION_COOKIE, sessionCookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && !env.appUrl.startsWith("http://localhost"),
    sameSite: "lax",
    path: "/",
    maxAge: expiresIn / 1000,
  });
  return Response.json({ ok: true });
}
