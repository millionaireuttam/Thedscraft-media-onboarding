import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/dal";

async function RoleRedirect(): Promise<null> {
  const user = await getCurrentUser();
  redirect(user.role === "sales" ? "/leads" : "/dashboard");
}

export default function Home() {
  return (
    <Suspense>
      <RoleRedirect />
    </Suspense>
  );
}
