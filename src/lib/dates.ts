// Dates are "YYYY-MM-DD" strings throughout, matching Meta's date_start.

export function todayIn(timeZone: string, offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isIsoDate(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** Splits [since, until] into windows of at most `size` days (Meta prefers smaller ranges with time_increment=1). */
export function chunkRange(since: string, until: string, size: number): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  let start = since;
  while (start <= until) {
    const end = addDays(start, size - 1);
    out.push([start, end < until ? end : until]);
    start = addDays(start, size);
  }
  return out;
}

export function resolveRange(
  params: { from?: string | string[]; to?: string | string[] },
  timeZone = "Asia/Kolkata",
): { from: string; to: string } {
  const to = isIsoDate(params.to) ? params.to : todayIn(timeZone);
  const from = isIsoDate(params.from) ? params.from : addDays(to, -6);
  return from <= to ? { from, to } : { from: to, to: from };
}
