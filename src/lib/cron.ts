import "server-only";
import { timingSafeEqual } from "node:crypto";
import { env } from "./env";

// Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
export function isAuthorizedCron(request: Request): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env.cronSecret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
