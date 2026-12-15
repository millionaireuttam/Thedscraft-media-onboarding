import { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import { Nav } from "./nav";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col gap-4 border-r border-zinc-200 bg-white p-4">
        <div className="px-3 text-sm font-semibold">Theascraft Media</div>
        <Suspense fallback={<Skeleton className="h-40" />}>
          <Nav />
        </Suspense>
      </aside>
      <main className="min-w-0 flex-1 p-6 lg:p-8">{children}</main>
    </div>
  );
}
