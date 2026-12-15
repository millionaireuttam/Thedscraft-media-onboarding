"use client";

import { isSignInWithEmailLink, signInWithEmailLink, signOut } from "firebase/auth";
import { useEffect, useRef, useState } from "react";
import { clientAuth } from "@/lib/firebase/client";
import { EMAIL_KEY } from "../../login/login-form";

export function FinishSignIn() {
  const [status, setStatus] = useState<"working" | "need-email" | "error">("working");
  const [error, setError] = useState("");
  const started = useRef(false);

  async function complete(email: string) {
    setStatus("working");
    const auth = clientAuth();
    try {
      const cred = await signInWithEmailLink(auth, email, window.location.href);
      const idToken = await cred.user.getIdToken();
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      await signOut(auth); // the server session cookie is what counts from here on
      window.localStorage.removeItem(EMAIL_KEY);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Sign-in failed");
      window.location.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message.replace("Firebase: ", "") : "Sign-in failed");
      setStatus("error");
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // The link lives in the URL, which only exists in the browser, so check after mount.
    void Promise.resolve().then(() => {
      if (!isSignInWithEmailLink(clientAuth(), window.location.href)) {
        setError("This isn't a valid sign-in link.");
        setStatus("error");
        return;
      }
      const email = window.localStorage.getItem(EMAIL_KEY);
      if (email) complete(email);
      else setStatus("need-email");
    });
  }, []);

  if (status === "need-email") {
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          complete(String(new FormData(e.currentTarget).get("email")).trim().toLowerCase());
        }}
      >
        <p className="text-sm text-zinc-600">You opened the link on a different device. Confirm your email to finish signing in.</p>
        <input name="email" type="email" required className="input" placeholder="you@company.com" />
        <button className="btn">Finish signing in</button>
      </form>
    );
  }
  if (status === "error") {
    return (
      <div className="flex flex-col gap-3">
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-900">{error}</p>
        <a href="/login" className="btn-secondary">
          Back to sign in
        </a>
      </div>
    );
  }
  return <p className="text-sm text-zinc-600">Signing you in…</p>;
}
