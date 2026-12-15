import { getCurrentUser } from "@/lib/dal";
import { C, db } from "@/lib/firebase/admin";
import type { ReportDoc } from "@/lib/reports";

export async function GET(_request: Request, ctx: RouteContext<"/api/reports/[id]">) {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const snap = await db().collection(C.reports).doc(id).get();
  const report = snap.data() as ReportDoc | undefined;
  // Clients may only open their own reports; sales have no reports access.
  const allowed = report && (user.role === "admin" || (user.role === "client" && report.client_id === user.clientId));
  if (!allowed) return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(report.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${id}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
