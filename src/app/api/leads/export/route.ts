import type { NextRequest } from "next/server";
import { listVisibleClients } from "@/lib/clients";
import { requireRole } from "@/lib/dal";
import { resolveRange } from "@/lib/dates";
import { leadsQuery } from "@/lib/leads-query";
import type { Lead } from "@/lib/meta/leads";

function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  // Stop spreadsheet apps from treating a lead's answer as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(request: NextRequest) {
  const user = await requireRole("admin", "sales");
  const p = request.nextUrl.searchParams;
  const { from, to } = resolveRange({ from: p.get("from") ?? undefined, to: p.get("to") ?? undefined });
  const clients = await listVisibleClients(user);
  const names = new Map(clients.map((c) => [c.id, c.name]));
  const client = p.get("client");
  const snap = await leadsQuery(from, to, client && names.has(client) ? client : null).limit(50_000).get();

  const header = ["Received (IST)", "Name", "Phone", "Email", "Client", "Campaign", "Ad", "Form ID"];
  const lines = snap.docs.map((d) => {
    const l = d.data() as Lead;
    const when = new Date(l.created_time).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    return [when, l.full_name, l.phone, l.email, l.client_id ? names.get(l.client_id) : "", l.campaign_name, l.ad_name, l.form_id]
      .map(csvCell)
      .join(",");
  });
  return new Response([header.join(","), ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${from}-to-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
