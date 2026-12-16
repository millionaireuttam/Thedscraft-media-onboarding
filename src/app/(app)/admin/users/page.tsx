import { Suspense } from "react";
import { Flash } from "@/components/flash";
import { Card, PageTitle, Skeleton } from "@/components/ui";
import { requireRole } from "@/lib/dal";
import { listVisibleClients } from "@/lib/clients";
import type { Profile } from "@/lib/dal";
import { C, db, rows } from "@/lib/firebase/admin";
import { inviteUser, removeUser, updateUser } from "../actions";

export default function UsersPage(props: PageProps<"/admin/users">) {
  return (
    <>
      <PageTitle sub="Admins see everything. Sales see the lead inbox. Clients see only their own numbers and reports.">
        Users
      </PageTitle>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <UsersContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

function RoleFields({ clients, role, clientId }: { clients: Array<{ id: string; name: string }>; role?: string; clientId?: string | null }) {
  return (
    <>
      <select name="role" defaultValue={role ?? "client"} className="input">
        <option value="admin">Admin / media team</option>
        <option value="sales">Sales team</option>
        <option value="client">Client</option>
      </select>
      <select name="client_id" defaultValue={clientId ?? ""} className="input min-w-44">
        <option value="">— client (for client users) —</option>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </>
  );
}

async function UsersContent({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  const me = await requireRole("admin");
  const sp = await searchParams;
  const [profileSnap, clients] = await Promise.all([db().collection(C.profiles).get(), listVisibleClients(me)]);
  const users = rows<Profile>(profileSnap).sort((a, b) => a.email.localeCompare(b.email));

  return (
    <>
      <Flash sp={sp} />
      <Card title="Add a user" className="mb-4">
        <form action={inviteUser} className="flex flex-wrap gap-3">
          <input name="email" type="email" required placeholder="Email" className="input min-w-64" />
          <input name="full_name" placeholder="Name (optional)" className="input" />
          <RoleFields clients={clients ?? []} />
          <button className="btn">Add user</button>
        </form>
        <p className="mt-2 text-xs text-zinc-500">They sign in with Continue with Google (if this is a Google address), or click Forgot password on the login page to set a password.</p>
      </Card>
      <Card title="All users">
        <div className="flex flex-col divide-y divide-zinc-100">
          {(users ?? []).map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-64 flex-1">
                <div className="text-sm font-medium">{u.full_name || u.email}</div>
                {u.full_name && <div className="text-xs text-zinc-500">{u.email}</div>}
              </div>
              <form action={updateUser} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={u.id} />
                <RoleFields clients={clients ?? []} role={u.role} clientId={u.client_id} />
                <button className="btn-secondary">Save</button>
              </form>
              {u.id !== me.id && (
                <form action={removeUser}>
                  <input type="hidden" name="id" value={u.id} />
                  <button className="text-sm text-red-700 hover:underline">Remove</button>
                </form>
              )}
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
