import { Suspense } from "react";
import { Card, PageTitle, Skeleton } from "@/components/ui";
import { requireRole } from "@/lib/dal";
import type { Client } from "@/lib/clients";
import { C, db, rows } from "@/lib/firebase/admin";
import { saveClient } from "../actions";

export default function ClientsPage() {
  return (
    <>
      <PageTitle sub="Each client gets their own login, numbers and reports.">Clients</PageTitle>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <ClientsContent />
      </Suspense>
    </>
  );
}

function ClientFields({ c }: { c?: { name: string; report_frequency: string; report_emails: string[] } }) {
  return (
    <>
      <input name="name" defaultValue={c?.name} placeholder="Client name" required className="input min-w-48" />
      <select name="report_frequency" defaultValue={c?.report_frequency ?? "weekly"} className="input">
        <option value="weekly">Weekly report (Mondays)</option>
        <option value="daily">Daily report</option>
        <option value="off">No email reports</option>
      </select>
      <input
        name="report_emails"
        defaultValue={c?.report_emails.join(", ")}
        placeholder="Report emails, comma separated"
        className="input min-w-72 flex-1"
      />
    </>
  );
}

async function ClientsContent() {
  await requireRole("admin");
  const [clientSnap, accSnap] = await Promise.all([
    db().collection(C.clients).get(),
    db().collection(C.accounts).select("client_id").get(),
  ]);
  const clients = rows<Client>(clientSnap).sort((a, b) => a.name.localeCompare(b.name));
  const accounts = accSnap.docs.map((d) => d.data() as { client_id: string | null });
  const accountCount = new Map<string, number>();
  for (const a of accounts) if (a.client_id) accountCount.set(a.client_id, (accountCount.get(a.client_id) ?? 0) + 1);

  return (
    <>
      <Card title="Add a client" className="mb-4">
        <form action={saveClient} className="flex flex-wrap gap-3">
          <ClientFields />
          <button className="btn">Add client</button>
        </form>
      </Card>
      <Card title="All clients">
        <div className="flex flex-col divide-y divide-zinc-100">
          {(clients ?? []).map((c) => (
            <form key={c.id} action={saveClient} className="flex flex-wrap items-center gap-3 py-3">
              <input type="hidden" name="id" value={c.id} />
              <ClientFields c={c} />
              <span className="text-xs text-zinc-500">{accountCount.get(c.id) ?? 0} ad account(s)</span>
              <button className="btn-secondary">Save</button>
            </form>
          ))}
          {!clients?.length && <p className="text-sm text-zinc-500">No clients yet.</p>}
        </div>
      </Card>
    </>
  );
}
