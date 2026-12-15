import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/flash";
import { Badge, Card, PageTitle, Skeleton } from "@/components/ui";
import { requireRole } from "@/lib/dal";
import { formatDateTime } from "@/lib/format";
import type { Client } from "@/lib/clients";
import { C, db, rows } from "@/lib/firebase/admin";
import type { MetaPageDoc } from "@/lib/meta/leads";
import type { AdAccount } from "@/lib/meta/sync";
import type { Connection } from "@/lib/meta/tokens";
import { syncNow, updateAccount, updatePage } from "../actions";

export default function MetaPage(props: PageProps<"/admin/meta">) {
  return (
    <>
      <PageTitle sub="Connect once. Spend, leads and CPL sync every hour; new form leads arrive within a minute.">
        Meta connection
      </PageTitle>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <MetaContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

function ClientSelect({ clients, value }: { clients: Array<{ id: string; name: string }>; value: string | null }) {
  return (
    <select name="client_id" defaultValue={value ?? ""} className="input">
      <option value="">— not assigned —</option>
      {clients.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

async function MetaContent({ searchParams }: { searchParams: PageProps<"/admin/meta">["searchParams"] }) {
  await requireRole("admin");
  const sp = await searchParams;
  // Only non-secret fields are selected; tokens never leave the server.
  const byName = <T extends { name: string }>(list: T[]) => list.sort((a, b) => a.name.localeCompare(b.name));
  const [connSnap, accSnap, pageSnap, clientSnap, runSnap] = await Promise.all([
    db().collection(C.connections).select("fb_user_name", "status", "last_error", "token_expires_at").get(),
    db().collection(C.accounts).get(),
    db().collection(C.pages).select("name", "client_id", "subscribed", "last_error").get(),
    db().collection(C.clients).select("name").get(),
    db().collection(C.runs).orderBy("started_at", "desc").limit(25).get(),
  ]);
  const connections = rows<Pick<Connection, "fb_user_name" | "status" | "last_error" | "token_expires_at">>(connSnap);
  const accounts = byName(rows<Omit<AdAccount, "id">>(accSnap));
  const pages = byName(rows<Pick<MetaPageDoc, "name" | "client_id" | "subscribed" | "last_error">>(pageSnap));
  const clients = byName(rows<Pick<Client, "name">>(clientSnap));
  const runs = rows<{ kind: string; ad_account_id: string | null; started_at: string; status: string; rows_written: number; error: string | null }>(runSnap);
  const names = new Map((accounts ?? []).map((a) => [a.id, a.name]));

  return (
    <>
      <Flash sp={sp} />
      <Card
        title="Facebook logins"
        className="mb-4"
        actions={
          <a href="/api/meta/connect" className="btn">
            Connect Meta
          </a>
        }
      >
        {connections?.length ? (
          <ul className="flex flex-col gap-2 text-sm">
            {connections.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3">
                <span className="font-medium">{c.fb_user_name}</span>
                <Badge tone={c.status === "active" ? "ok" : "error"}>{c.status}</Badge>
                <span className="text-zinc-500">Login valid until {formatDateTime(c.token_expires_at)}</span>
                <Link href={`/admin/meta/select?connection=${c.id}`} className="text-blue-700 hover:underline">
                  Choose accounts &amp; Pages
                </Link>
                {c.last_error && <span className="w-full text-xs text-red-700">{c.last_error}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">
            Not connected yet. Click <strong>Connect Meta</strong> and log in with a Facebook user that can see your own and your clients&apos;
            ad accounts (through partner access).
          </p>
        )}
      </Card>

      <Card
        title="Ad accounts"
        className="mb-4"
        actions={
          <form action={syncNow}>
            <button className="btn-secondary">Sync all now</button>
          </form>
        }
      >
        <div className="-m-4 overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Account</th>
                <th>Client · tracking</th>
                <th>Last sync</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(accounts ?? []).map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.name}
                    <div className="text-xs text-zinc-500">{a.id}</div>
                  </td>
                  <td>
                    <form action={updateAccount} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={a.id} />
                      <ClientSelect clients={clients ?? []} value={a.client_id} />
                      <label className="flex items-center gap-1 text-xs">
                        <input type="checkbox" name="active" defaultChecked={a.active} /> Track
                      </label>
                      <button className="btn-secondary">Save</button>
                    </form>
                  </td>
                  <td className="text-zinc-600">
                    {a.backfilled_at ? formatDateTime(a.last_synced_at) : <Badge tone="warn">Backfill pending</Badge>}
                    {a.last_error && <div className="max-w-72 text-xs text-red-700">{a.last_error}</div>}
                  </td>
                  <td>
                    <form action={syncNow}>
                      <input type="hidden" name="account_id" value={a.id} />
                      <button className="text-sm text-blue-700 hover:underline">Sync</button>
                    </form>
                  </td>
                </tr>
              ))}
              {!accounts?.length && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-zinc-500">
                    No ad accounts selected yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Pages (lead forms)" className="mb-4">
        <div className="-m-4 overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Page</th>
                <th>Client</th>
                <th>Lead webhook</th>
              </tr>
            </thead>
            <tbody>
              {(pages ?? []).map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>
                    <form action={updatePage} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <ClientSelect clients={clients ?? []} value={p.client_id} />
                      <button className="btn-secondary">Save</button>
                    </form>
                  </td>
                  <td>
                    <Badge tone={p.subscribed ? "ok" : "error"}>{p.subscribed ? "Receiving leads" : "Not subscribed"}</Badge>
                    {p.last_error && <div className="max-w-72 text-xs text-red-700">{p.last_error}</div>}
                  </td>
                </tr>
              ))}
              {!pages?.length && (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-zinc-500">
                    No Pages selected yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Recent sync runs">
        <div className="-m-4 overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Started</th>
                <th>Type</th>
                <th>Account</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {(runs ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap text-zinc-600">{formatDateTime(r.started_at)}</td>
                  <td className="capitalize">{r.kind}</td>
                  <td>{r.ad_account_id ? names.get(r.ad_account_id) ?? r.ad_account_id : "—"}</td>
                  <td>
                    <Badge tone={r.status === "ok" ? "ok" : r.status === "error" ? "error" : "muted"}>{r.status}</Badge>{" "}
                    {r.status === "ok" && <span className="text-xs text-zinc-500">{r.rows_written} rows</span>}
                    {r.error && <div className="max-w-96 text-xs text-red-700">{r.error}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
