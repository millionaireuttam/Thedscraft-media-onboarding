import { Suspense } from "react";
import { Flash } from "@/components/flash";
import { Card, PageTitle, Skeleton } from "@/components/ui";
import { listVisibleClients } from "@/lib/clients";
import { requireRole } from "@/lib/dal";
import { addDays, todayIn } from "@/lib/dates";
import { formatDateTime, formatInr, formatInt } from "@/lib/format";
import { C, db } from "@/lib/firebase/admin";
import type { ReportDoc } from "@/lib/reports";
import { generateReport } from "../admin/actions";

export default function ReportsPage(props: PageProps<"/reports">) {
  return (
    <>
      <PageTitle sub="Daily or weekly PDF reports. Each one is emailed to the client and kept here.">Reports</PageTitle>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <ReportsContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

type Totals = { spend?: number | null; leads?: number | null; cpl?: number | null };

async function ReportsContent({ searchParams }: { searchParams: PageProps<"/reports">["searchParams"] }) {
  const user = await requireRole("admin", "client");
  const sp = await searchParams;
  // Clients only ever see their own reports. The PDF bytes are not loaded here.
  let q: FirebaseFirestore.Query = db().collection(C.reports);
  if (user.role === "client") q = q.where("client_id", "==", user.clientId ?? "-");
  const snap = await q
    .orderBy("end_date", "desc")
    .limit(200)
    .select("client_name", "period", "start_date", "end_date", "totals", "sent_at")
    .get();
  const reports = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportDoc, "pdf">) }));
  const clients = user.role === "admin" ? await listVisibleClients(user) : [];
  const yesterday = todayIn("Asia/Kolkata", -1);

  return (
    <>
      <Flash sp={sp} />
      {user.role === "admin" && (
        <Card title="Generate a report now" className="mb-4">
          <form action={generateReport} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-zinc-600">
              Client
              <select name="client_id" required className="input min-w-48">
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-zinc-600">
              Type
              <select name="period" className="input">
                <option value="weekly">Weekly</option>
                <option value="daily">Daily</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-zinc-600">
              From
              <input type="date" name="start" defaultValue={addDays(yesterday, -6)} className="input" required />
            </label>
            <label className="flex flex-col gap-1 text-xs text-zinc-600">
              To
              <input type="date" name="end" defaultValue={yesterday} className="input" required />
            </label>
            <label className="flex items-center gap-2 pb-1.5 text-sm">
              <input type="checkbox" name="email" /> Email it to the client
            </label>
            <button className="btn" disabled={!clients.length}>
              Generate
            </button>
          </form>
        </Card>
      )}

      <Card title="Past reports">
        <div className="-m-4 overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Period</th>
                {user.role === "admin" && <th>Client</th>}
                <th className="num">Spent</th>
                <th className="num">Leads</th>
                <th className="num">CPL</th>
                <th>Emailed</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(reports ?? []).map((r) => {
                const t = r.totals as Totals;
                return (
                  <tr key={r.id}>
                    <td>
                      <span className="capitalize">{r.period}</span>{" "}
                      <span className="text-zinc-500">
                        {r.start_date === r.end_date ? r.start_date : `${r.start_date} → ${r.end_date}`}
                      </span>
                    </td>
                    {user.role === "admin" && <td>{r.client_name}</td>}
                    <td className="num">{formatInr(t.spend)}</td>
                    <td className="num">{formatInt(t.leads)}</td>
                    <td className="num">{formatInr(t.cpl)}</td>
                    <td className="text-zinc-600">{r.sent_at ? formatDateTime(r.sent_at) : "—"}</td>
                    <td>
                      <a className="text-blue-700 hover:underline" href={`/api/reports/${r.id}`} target="_blank" rel="noreferrer">
                        View PDF
                      </a>
                    </td>
                  </tr>
                );
              })}
              {!reports?.length && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-zinc-500">
                    No reports yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
