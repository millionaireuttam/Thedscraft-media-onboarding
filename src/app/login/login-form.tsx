"use client";

import { sendSignInLinkToEmail } from "firebase/auth";
import { useState } from "react";
import { clientAuth } from "@/lib/firebase/client";

export const EMAIL_KEY = "theascraft:signin-email";

export function LoginForm() {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim().toLowerCase();
    setState("sending");
    setError(null);
    try {
      await sendSignInLinkToEmail(clientAuth(), email, {
        url: `${window.location.origin}/auth/finish`,
        handleCodeInApp: true,
      });
      window.localStorage.setItem(EMAIL_KEY, email);
      setState("sent");
    } catch (err) {
      console.error(err);
      const code = (err as { code?: string }).code ?? "";
      setError(
        code === "auth/operation-not-allowed"
          ? "Email-link sign-in is switched off in Firebase. Turn on \"Email link (passwordless sign-in)\" under Authentication → Sign-in method → Email/Password."
          : code === "auth/invalid-email"
            ? "That email address isn't valid."
            : code === "auth/quota-exceeded"
              ? "Firebase's daily sign-in email limit was reached. Try again tomorrow."
              : "Could not send the sign-in link. Check the email address and try again in a minute.",
      );
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">
        A sign-in link is on its way. Open it on this device. Check spam if you don&apos;t see it in a minute.
      </p>
    );
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Work email
        <input name="email" type="email" required autoComplete="email" className="input" placeholder="you@company.com" />
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button className="btn" disabled={state === "sending"}>
        {state === "sending" ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}
