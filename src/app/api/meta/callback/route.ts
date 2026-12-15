import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { encryptSecret } from "@/lib/crypto";
import { requireRole } from "@/lib/dal";
import { env } from "@/lib/env";
import { C, db, nowIso } from "@/lib/firebase/admin";
import { exchangeCode, getMe } from "@/lib/meta/oauth";

export async function GET(request: NextRequest) {
  const user = await requireRole("admin");
  const params = request.nextUrl.searchParams;
  const jar = await cookies();
  const expectedState = jar.get("meta_oauth_state")?.value;
  jar.delete({ name: "meta_oauth_state", path: "/api/meta/callback" });

  const back = (q: string) => NextResponse.redirect(`${env.appUrl}/admin/meta?${q}`);
  if (params.get("error")) return back(`error=${encodeURIComponent(params.get("error_description") ?? "Login cancelled")}`);
  const code = params.get("code");
  if (!code || !expectedState || params.get("state") !== expectedState) return back("error=Invalid+login+state");

  try {
    const { token, expiresAt } = await exchangeCode(code);
    const me = await getMe(token);
    // One document per Facebook user; reconnecting replaces the token.
    const ref = db().collection(C.connections).doc(me.id);
    const prev = await ref.get();
    await ref.set(
      {
        fb_user_id: me.id,
        fb_user_name: me.name,
        access_token_encrypted: encryptSecret(token),
        token_expires_at: expiresAt,
        status: "active",
        last_error: null,
        connected_by: user.id,
        updated_at: nowIso(),
        ...(prev.exists ? {} : { created_at: nowIso() }),
      },
      { merge: true },
    );
    return NextResponse.redirect(`${env.appUrl}/admin/meta/select?connection=${me.id}`);
  } catch (e) {
    return back(`error=${encodeURIComponent(e instanceof Error ? e.message : "Connection failed")}`);
  }
}
