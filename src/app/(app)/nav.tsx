import Link from "next/link";
import { getCurrentUser, type Role } from "@/lib/dal";

const LINKS: Array<{ href: string; label: string; roles: Role[] }> = [
  { href: "/dashboard", label: "Dashboard", roles: ["admin", "client"] },
  { href: "/leads", label: "Lead inbox", roles: ["admin", "sales"] },
  { href: "/reports", label: "Reports", roles: ["admin", "client"] },
  { href: "/admin/meta", label: "Meta connection", roles: ["admin"] },
  { href: "/admin/clients", label: "Clients", roles: ["admin"] },
  { href: "/admin/users", label: "Users", roles: ["admin"] },
];

export async function Nav() {
  const user = await getCurrentUser();
  return (
    <>
      <nav className="flex flex-col gap-0.5">
        {LINKS.filter((l) => l.roles.includes(user.role)).map((l) => (
          <Link key={l.href} href={l.href} className="rounded-md px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100">
            {l.label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto border-t border-zinc-200 pt-3 text-xs text-zinc-500">
        <div className="truncate" title={user.email}>
          {user.email}
        </div>
        <div className="capitalize">{user.role}</div>
        <form action="/auth/signout" method="post" className="mt-2">
          <button className="text-zinc-700 underline">Sign out</button>
        </form>
      </div>
    </>
  );
}
