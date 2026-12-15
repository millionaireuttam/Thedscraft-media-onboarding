// Runs once when the server starts. When ENABLE_LOCAL_SCHEDULER=1 (running on a PC
// rather than Vercel, whose crons call /api/cron/* instead), it starts the jobs in-process.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.ENABLE_LOCAL_SCHEDULER === "1") {
    const { startScheduler } = await import("./lib/scheduler");
    startScheduler();
  }
}
