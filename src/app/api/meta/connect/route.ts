import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/dal";
import { env } from "@/lib/env";
import { loginDialogUrl } from "@/lib/meta/oauth";

export async function GET() {
  await requireRole("admin");
  if (!process.env.META_APP_ID || !process.env.META_APP_SECRET) {
    const msg =
      "The Meta app isn't set up yet. Add META_APP_ID and META_APP_SECRET in Vercel → Settings → Environment Variables, then redeploy.";
    return NextResponse.redirect(`${env.appUrl}/admin/meta?error=${encodeURIComponent(msg)}`);
  }
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set("meta_oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600,
    path: "/api/meta/callback",
  });
  return NextResponse.redirect(loginDialogUrl(state));
}
