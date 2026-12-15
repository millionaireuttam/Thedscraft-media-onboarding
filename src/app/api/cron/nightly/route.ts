import { isAuthorizedCron } from "@/lib/cron";
import { runNightly } from "@/lib/jobs";

export const maxDuration = 300;

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json(await runNightly());
}
