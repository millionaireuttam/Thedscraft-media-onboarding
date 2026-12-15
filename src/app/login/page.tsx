import { Suspense } from "react";
import { LoginForm } from "./login-form";

const MESSAGES: Record<string, string> = {
  "no-profile": "Your account isn't set up yet. Ask an admin to add you.",
  expired: "Your session expired. Sign in again.",
};

async function LinkError({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { error } = await searchParams;
  if (typeof error !== "string") return null;
  return <p className="mb-3 rounded-md bg-red-50 p-3 text-sm text-red-900">{MESSAGES[error] ?? error}</p>;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-6">
        <h1 className="text-lg font-semibold">Theascraft Media Tracking</h1>
        <p className="mb-5 mt-1 text-sm text-zinc-500">Sign in to see your Meta Ads numbers.</p>
        <Suspense>
          <LinkError searchParams={props.searchParams} />
        </Suspense>
        <LoginForm />
      </div>
    </main>
  );
}
