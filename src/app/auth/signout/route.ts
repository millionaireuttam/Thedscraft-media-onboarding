import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { adminAuth } from "@/lib/firebase/admin";
import { SESSION_COOKIE } from "@/lib/session";

export async function POST(request: NextRequest) {
  const jar = await cookies();
  const cookie = jar.get(SESSION_COOKIE)?.value;
  jar.delete(SESSION_COOKIE);
  if (cookie) {
    try {
      const { uid } = await adminAuth().verifySessionCookie(cookie);
      await adminAuth().revokeRefreshTokens(uid);
    } catch {
      // Already invalid.
    }
  }
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
