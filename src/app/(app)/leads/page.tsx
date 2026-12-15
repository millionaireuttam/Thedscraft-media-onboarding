import { Suspense } from "react";
import { RangeFilter } from "@/components/range-filter";
import { Card, PageTitle, Skeleton } from "@/components/ui";
import { listVisibleClients, pickParam } from "@/lib/clients";
import { requireRole } from "@/lib/dal";
import { resolveRange } from "@/lib/dates";
import { formatDateTime } from "@/lib/format";
import { leadsQuery } from "@/lib/leads-query";
import type { Lead } from "@/lib/meta/leads";

const PAGE_SIZE = 100;

export default function LeadsPage(props: PageProps<"/leads">) {
  return (
    <>
      <PageTitle sub="Every lead-form submission, usually within a minute of it arriving on Meta.">Lead inbox</PageTitle>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <LeadsContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function LeadsContent({ searchParams }: { searchParams: PageProps<"/leads">["searchParams"] }) {
  const user = await requireRole("admin", "sales");
  const sp = await searchParams;
  const { from, to } = resolveRange(sp);
  const clients = await listVisibleClients(user);
  const requested = pickParam(sp.client);
  const clientId = clients.some((c) => c.id === requested) ? requested! : null;
  const page = Math.max(1, Number(pickParam(sp.page)) || 1);

  const q = leadsQuery(from, to, clientId);
  const [countSnap, snap] = await Promise.all([
    q.count().get(),
    q.offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).get(),
  ]);
  const count = countSnap.data().count;
  const names = new Map(clients.map((c) => [c.id, c.name]));
  const leads = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Lead) }));

  const qs = new URLSearchParams({ from, to, ...(clientId ? { client: clientId } : {}) });
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

  return (
    <>
      <RangeFilter
        from={from}
        to={to}
        clients={clients}
        clientId={clientId}
        extra={
          <a className="btn-secondary" href={`/api/leads/export?${qs}`}>
            Export CSV
          </a>
        }
      />
      <Card title={`${count ?? 0} leads`}>
        <div className="-m-4 overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Received</th>
                <th>Name</th>
                <th>Phone</th>
                <th>Email</th>
                <th>Client</th>
                <th>Campaign / ad</th>
              </tr>
            </thead>
            <tbody>
              {(leads ?? []).map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap text-zinc-600">{formatDateTime(l.created_time)}</td>
                  <td className="font-medium">{l.full_name ?? "—"}</td>
                  <td className="whitespace-nowrap">
                    {l.phone ? (
                      <a className="text-blue-700 hover:underline" href={`tel:${l.phone.replace(/[^\d+]/g, "")}`}>
                        {l.phone}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    {l.email ? (
                      <a className="text-blue-700 hover:underline" href={`mailto:${l.email}`}>
                        {l.email}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{(l.client_id && names.get(l.client_id)) ?? "—"}</td>
                  <td className="text-zinc-600">
                    {l.campaign_name ?? "—"}
                    {l.ad_name && <div className="text-xs text-zinc-500">{l.ad_name}</div>}
                  </td>
                </tr>
              ))}
              {!leads?.length && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-zinc-500">
                    No leads in this range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      {pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm">
          {page > 1 && <a className="btn-secondary" href={`?${qs}&page=${page - 1}`}>Previous</a>}
          <span className="text-zinc-500">
            Page {page} of {pages}
          </span>
          {page < pages && <a className="btn-secondary" href={`?${qs}&page=${page + 1}`}>Next</a>}
        </div>
      )}
    </>
  );
}
