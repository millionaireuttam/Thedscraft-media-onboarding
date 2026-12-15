// In-process scheduler for running on a PC. Times are IST.
//   :05 every hour  → hourly sync (spend/leads/CPL + new leads)
//   03:00 daily     → nightly re-check of last 3 days, all levels
//   08:00 daily     → daily reports (weekly ones on Mondays)
// If the PC was off at those times, each job runs once as soon as it is back on.

type Job = { name: string; slot: (day: string, h: number) => string; due: (h: number, m: number) => boolean; run: () => Promise<unknown> };

let started = false;
const running = new Set<string>();
const lastRun = new Map<string, string>();

function istNow() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { day: `${get("year")}-${get("month")}-${get("day")}`, h: Number(get("hour")), m: Number(get("minute")) };
}

async function runJob(job: Job, slot: string) {
  if (running.has(job.name)) return;
  running.add(job.name);
  lastRun.set(job.name, slot);
  const t0 = Date.now();
  try {
    const result = await job.run();
    console.log(`[scheduler] ${job.name} done in ${Math.round((Date.now() - t0) / 1000)}s`, JSON.stringify(result).slice(0, 500));
  } catch (e) {
    console.error(`[scheduler] ${job.name} failed`, e);
  } finally {
    running.delete(job.name);
  }
}

export function startScheduler() {
  if (started) return;
  started = true;

  const load = () => import("./jobs");
  const jobs: Job[] = [
    { name: "hourly", slot: (d, h) => `${d} ${h}`, due: (_h, m) => m >= 5, run: async () => (await load()).runHourly() },
    { name: "nightly", slot: (d) => d, due: (h) => h >= 3, run: async () => (await load()).runNightly() },
    { name: "reports", slot: (d) => d, due: (h) => h >= 8, run: async () => (await load()).runReports() },
  ];

  const tick = () => {
    const { day, h, m } = istNow();
    for (const job of jobs) {
      const slot = job.slot(day, h);
      if (job.due(h, m) && lastRun.get(job.name) !== slot) void runJob(job, slot);
    }
  };

  console.log("[scheduler] started (hourly sync at :05, nightly 03:00 IST, reports 08:00 IST)");
  setTimeout(tick, 60_000);
  setInterval(tick, 60_000).unref?.();
}
