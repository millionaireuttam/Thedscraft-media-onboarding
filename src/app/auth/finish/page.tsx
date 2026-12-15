import { FinishSignIn } from "./finish";

export default function FinishPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-6">
        <h1 className="mb-4 text-lg font-semibold">Theascraft Media Tracking</h1>
        <FinishSignIn />
      </div>
    </main>
  );
}
