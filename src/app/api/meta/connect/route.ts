import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/dal";
import { loginDialogUrl } from "@/lib/meta/oauth";

export async function GET() {
  await requireRole("admin");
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
