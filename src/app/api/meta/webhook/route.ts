import { after, type NextRequest } from "next/server";
import { alertAdmins } from "@/lib/email";
import { env } from "@/lib/env";
import { C, db, nowIso } from "@/lib/firebase/admin";
import { verifyWebhookSignature } from "@/lib/meta/graph";
import { fetchAndStoreLead } from "@/lib/meta/leads";

// Meta's one-time subscription handshake.
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === env.metaWebhookVerifyToken) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

type LeadgenChange = { field: string; value: { leadgen_id: string; page_id: string } };
type WebhookBody = { object: string; entry?: Array<{ id: string; changes?: LeadgenChange[] }> };

export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new Response("Bad signature", { status: 401 });
  }
  const body = JSON.parse(raw) as WebhookBody;
  const events =
    body.object === "page"
      ? (body.entry ?? []).flatMap((e) => (e.changes ?? []).filter((c) => c.field === "leadgen").map((c) => c.value))
      : [];

  // Acknowledge immediately; Meta retries if we're slow. Fetch lead details after responding.
  after(async () => {
    for (const ev of events) {
      try {
        await fetchAndStoreLead(ev.leadgen_id, ev.page_id);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        console.error("[webhook] lead fetch failed", ev.leadgen_id, message);
        await db().collection(C.runs).add({
          kind: "webhook",
          ad_account_id: null,
          started_at: nowIso(),
          finished_at: nowIso(),
          status: "error",
          rows_written: 0,
          error: `Lead ${ev.leadgen_id}: ${message}`,
        });
        await alertAdmins(
          "A new lead could not be saved",
          `Lead ${ev.leadgen_id} on Page ${ev.page_id}: ${message}. The hourly check will retry it.`,
        );
      }
    }
  });
  return new Response("OK", { status: 200 });
}
