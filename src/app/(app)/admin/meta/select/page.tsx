import { Suspense } from "react";
import { Card, Notice, PageTitle, Skeleton } from "@/components/ui";
import { pickParam } from "@/lib/clients";
import { requireRole } from "@/lib/dal";
import { listAdAccounts, listPages } from "@/lib/meta/oauth";
import { tokenForConnection } from "@/lib/meta/tokens";
import type { Client } from "@/lib/clients";
import { C, db, rows } from "@/lib/firebase/admin";
import { saveMetaSelection } from "../../actions";

export default function SelectPage(props: PageProps<"/admin/meta/select">) {
  return (
    <>
      <PageTitle sub="Tick what to track and assign each to a client. The last 90 days are pulled straight away.">
        Choose ad accounts and Pages
      </PageTitle>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <SelectContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

function ClientSelect({ name, clients, value }: { name: string; clients: Array<{ id: string; name: string }>; value?: string | null }) {
  return (
    <select name={name} defaultValue={value ?? ""} className="input">
      <option value="">— not assigned —</option>
      {clients.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

async function SelectContent({ searchParams }: { searchParams: PageProps<"/admin/meta/select">["searchParams"] }) {
  await requireRole("admin");
  const connectionId = pickParam((await searchParams).connection);
  if (!connectionId) return <Notice tone="error">Missing connection. Start again from Connect Meta.</Notice>;

  let accounts, pages;
  try {
    const token = await tokenForConnection(connectionId);
    [accounts, pages] = await Promise.all([listAdAccounts(token), listPages(token)]);
  } catch (e) {
    return <Notice tone="error">Couldn&apos;t load accounts from Meta: {e instanceof Error ? e.message : String(e)}</Notice>;
  }
  const [clientSnap, accSnap, pageSnap] = await Promise.all([
    db().collection(C.clients).select("name").get(),
    db().collection(C.accounts).select("client_id").get(),
    db().collection(C.pages).select("client_id").get(),
  ]);
  const clients = rows<Pick<Client, "name">>(clientSnap).sort((a, b) => a.name.localeCompare(b.name));
  const savedAccounts = rows<{ client_id: string | null }>(accSnap);
  const savedPages = rows<{ client_id: string | null }>(pageSnap);
  const accClient = new Map((savedAccounts ?? []).map((a) => [a.id, a.client_id]));
  const pageClient = new Map((savedPages ?? []).map((p) => [p.id, p.client_id]));

  return (
    <form action={saveMetaSelection}>
      <input type="hidden" name="connection_id" value={connectionId} />
      {!clients?.length && <Notice>Add your clients first (Clients page) so you can assign accounts to them. You can also assign later.</Notice>}

      <Card title={`Ad accounts (${accounts.length})`} className="mb-4">
        <div className="flex flex-col divide-y divide-zinc-100">
          {accounts.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-3 py-2">
              <label className="flex min-w-80 flex-1 items-center gap-2 text-sm">
                <input type="checkbox" name="account" value={a.id} defaultChecked={accClient.has(a.id)} />
                <span>
                  {a.name} <span className="text-xs text-zinc-500">{a.id} · {a.currency} · {a.timezone_name}</span>
                </span>
              </label>
              <ClientSelect name={`client:${a.id}`} clients={clients ?? []} value={accClient.get(a.id)} />
            </div>
          ))}
          {!accounts.length && <p className="text-sm text-zinc-500">This Facebook user can&apos;t see any ad accounts.</p>}
        </div>
      </Card>

      <Card title={`Pages with lead forms (${pages.length})`} className="mb-4">
        <div className="flex flex-col divide-y divide-zinc-100">
          {pages.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 py-2">
              <label className="flex min-w-80 flex-1 items-center gap-2 text-sm">
                <input type="checkbox" name="page" value={p.id} defaultChecked={pageClient.has(p.id)} />
                {p.name}
              </label>
              <ClientSelect name={`client:${p.id}`} clients={clients ?? []} value={pageClient.get(p.id)} />
            </div>
          ))}
          {!pages.length && <p className="text-sm text-zinc-500">This Facebook user doesn&apos;t manage any Pages.</p>}
        </div>
      </Card>

      <button className="btn">Save and start syncing</button>
    </form>
  );
}
