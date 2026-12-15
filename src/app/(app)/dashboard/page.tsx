import { Suspense } from "react";
import { DailyChart } from "@/components/daily-chart";
import { RangeFilter } from "@/components/range-filter";
import { Badge, Card, Notice, PageTitle, Skeleton, Stat } from "@/components/ui";
import { listVisibleClients, pickParam } from "@/lib/clients";
import { requireRole } from "@/lib/dal";
import { resolveRange } from "@/lib/dates";
import { formatDateTime, formatInr, formatInt } from "@/lib/format";
import { getDashboard } from "@/lib/insights";

export default function DashboardPage(props: PageProps<"/dashboard">) {
  return (
    <>
      <PageTitle sub="Spend, leads and cost per lead, exactly as Meta reports them. Updated every hour.">Dashboard</PageTitle>
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-4">
      <Skeleton className="h-10 w-96" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}

async function DashboardContent({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  const user = await requireRole("admin", "client");
  const sp = await searchParams;
  const { from, to } = resolveRange(sp);
  const clients = user.role === "admin" ? await listVisibleClients(user) : undefined;
  const requested = pickParam(sp.client);
  const clientId = user.role === "admin" ? (clients?.some((c) => c.id === requested) ? requested! : null) : user.clientId;

  if (user.role === "client" && !user.clientId) {
    return <Notice>Your login isn&apos;t linked to a client yet. Ask your Theascraft contact to finish setting it up.</Notice>;
  }

  const d = await getDashboard(user, clientId, from, to);
  const { total } = d.range;
  const lastSync = d.accounts.map((a) => a.last_synced_at).filter(Boolean).sort().at(-1) ?? null;

  return (
    <>
      <RangeFilter from={from} to={to} clients={clients} clientId={clientId} />

      {d.rangeError && (
        <Notice tone="error">
          Meta couldn&apos;t be reached for live range totals ({d.rangeError}). Showing totals from stored daily numbers; range CPL is
          unavailable until Meta responds.
        </Notice>
      )}
      {!d.accounts.length && <Notice>No ad accounts are assigned yet. {user.role === "admin" && "Connect Meta and assign accounts to clients."}</Notice>}

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Stat label="Amount spent" value={formatInr(total.spend)} />
        <Stat label="Leads" value={formatInt(total.leads)} note="Form leads + website leads" />
        <Stat
          label="Cost per lead"
          value={formatInr(total.cpl)}
          note={total.blended ? `Blended across ${d.accounts.length} ad accounts` : "As reported by Meta for this range"}
        />
      </div>

      <Card title="Daily spend and leads" className="mb-4">
        <DailyChart data={d.daily} />
      </Card>

      {d.range.accounts.length > 1 && (
        <Card title="By ad account" className="mb-4">
          <MetricsTable rows={d.range.accounts.map((a) => ({ key: a.accountId, name: a.accountName, ...a }))} />
        </Card>
      )}

      <Card title="By campaign" className="mb-4">
        {d.range.campaigns.length ? (
          <MetricsTable
            rows={d.range.campaigns.map((c) => ({ key: c.campaignId, name: c.campaignName, sub: d.accounts.length > 1 ? c.accountName : undefined, ...c }))}
          />
        ) : (
          <p className="text-sm text-zinc-500">No campaign spend in this range.</p>
        )}
      </Card>

      <p className="text-xs text-zinc-500">
        Last synced {formatDateTime(lastSync)}.{" "}
        {d.accounts.some((a) => a.last_error) && <Badge tone="warn">Some accounts had a sync problem</Badge>}
      </p>
    </>
  );
}

function MetricsTable({
  rows,
}: {
  rows: Array<{ key: string; name: string; sub?: string; spend: number | null; leads: number | null; cpl: number | null }>;
}) {
  return (
    <div className="-m-4 overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th className="num">Spent</th>
            <th className="num">Leads</th>
            <th className="num">CPL</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>
                {r.name}
                {r.sub && <div className="text-xs text-zinc-500">{r.sub}</div>}
              </td>
              <td className="num">{formatInr(r.spend)}</td>
              <td className="num">{formatInt(r.leads)}</td>
              <td className="num">{formatInr(r.cpl)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
