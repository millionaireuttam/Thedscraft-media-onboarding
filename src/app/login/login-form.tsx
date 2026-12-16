"use client";

import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { useState } from "react";
import { clientAuth } from "@/lib/firebase/client";

type Mode = "signin" | "signup" | "reset";

const MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "Wrong email or password.",
  "auth/invalid-login-credentials": "Wrong email or password.",
  "auth/wrong-password": "Wrong email or password.",
  "auth/user-not-found": "Wrong email or password.",
  "auth/invalid-email": "That email address isn't valid.",
  "auth/email-already-in-use": "An account with this email already exists. Sign in, or use \"Forgot password\" to set a password.",
  "auth/weak-password": "Use a password of at least 8 characters.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "auth/popup-closed-by-user": "The Google window was closed before signing in.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for this site and try again.",
  "auth/unauthorized-domain": "This web address isn't allowed in Firebase yet. Add it under Authentication → Settings → Authorized domains.",
  "auth/operation-not-allowed": "This sign-in method is switched off in Firebase.",
  "auth/network-request-failed": "Network error. Check your connection and try again.",
};

function message(err: unknown) {
  const code = (err as { code?: string }).code ?? "";
  if (MESSAGES[code]) return MESSAGES[code];
  return err instanceof Error ? err.message.replace(/^Firebase: /, "") : "Sign-in failed. Try again.";
}

/** Hands the Firebase ID token to the server, which sets the session cookie if this person has access. */
async function startSession(user: User) {
  const idToken = await user.getIdToken(true);
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  await signOut(clientAuth()); // from here on the server session cookie is what counts
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Sign-in failed");
  window.location.replace("/");
}

export function LoginForm() {
  const [mode, setMode] = useState<Mode>("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
    setNotice(null);
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      console.error(e);
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const google = () =>
    run(async () => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const cred = await signInWithPopup(clientAuth(), provider);
      await startSession(cred.user);
    });

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    const auth = clientAuth();

    if (mode === "reset") {
      return run(async () => {
        await sendPasswordResetEmail(auth, email, { url: `${window.location.origin}/login` });
        setNotice("If that email has an account, a link to set a new password is on its way. Check spam too.");
      });
    }
    if (mode === "signup") {
      return run(async () => {
        if (password.length < 8) throw Object.assign(new Error(), { code: "auth/weak-password" });
        if (password !== String(form.get("confirm") ?? "")) throw new Error("The two passwords don't match.");
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await sendEmailVerification(cred.user, { url: `${window.location.origin}/login` });
        await signOut(auth);
        switchMode("signin");
        setNotice("Account created. We've emailed you a verification link: open it, then sign in here.");
      });
    }
    return run(async () => {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (!cred.user.emailVerified) {
        await sendEmailVerification(cred.user, { url: `${window.location.origin}/login` }).catch(() => undefined);
        await signOut(auth);
        throw new Error("Verify your email first. We've sent you a new verification link.");
      }
      await startSession(cred.user);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {mode !== "reset" && (
        <>
          <button type="button" onClick={google} disabled={busy} className="btn-secondary w-full py-2">
            <GoogleIcon />
            Continue with Google
          </button>
          <div className="flex items-center gap-3 text-xs text-zinc-400">
            <span className="h-px flex-1 bg-zinc-200" />
            or with email
            <span className="h-px flex-1 bg-zinc-200" />
          </div>
        </>
      )}

      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Work email
          <input name="email" type="email" required autoComplete="email" className="input" placeholder="you@company.com" />
        </label>
        {mode !== "reset" && (
          <label className="flex flex-col gap-1 text-sm">
            Password
            <input
              name="password"
              type="password"
              required
              minLength={mode === "signup" ? 8 : undefined}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              className="input"
            />
          </label>
        )}
        {mode === "signup" && (
          <label className="flex flex-col gap-1 text-sm">
            Confirm password
            <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
          </label>
        )}
        {error && <p className="text-sm text-red-700">{error}</p>}
        {notice && <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-900">{notice}</p>}
        <button className="btn py-2" disabled={busy}>
          {busy ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
        </button>
      </form>

      <div className="flex justify-between text-sm">
        {mode === "signin" ? (
          <>
            <button type="button" className="text-blue-700 hover:underline" onClick={() => switchMode("reset")}>
              Forgot password?
            </button>
            <button type="button" className="text-blue-700 hover:underline" onClick={() => switchMode("signup")}>
              Create account
            </button>
          </>
        ) : (
          <button type="button" className="text-blue-700 hover:underline" onClick={() => switchMode("signin")}>
            ← Back to sign in
          </button>
        )}
      </div>
      <p className="text-xs text-zinc-500">Only people added by a Theascraft admin can get in.</p>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
