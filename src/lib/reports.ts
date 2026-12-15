import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { addDays, todayIn } from "./dates";
import { alertAdmins, escapeHtml, sendEmail } from "./email";
import { env } from "./env";
import { C, db, nowIso } from "./firebase/admin";
import { accountsFor, dailySeries, fetchRangeFromMeta, storedRows, type RangeResult } from "./insights";
import type { Client } from "./clients";

export type Period = "daily" | "weekly";

// Standard PDF fonts have no ₹ glyph, so the PDF writes "INR".
const money = (n: number | null) =>
  n == null ? "-" : `INR ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const count = (n: number | null) => (n == null ? "-" : n.toLocaleString("en-IN"));

export function periodRange(period: Period, timeZone = env.reportTimezone): { start: string; end: string } {
  const yesterday = todayIn(timeZone, -1);
  if (period === "daily") return { start: yesterday, end: yesterday };
  // Previous Monday–Sunday week.
  const today = todayIn(timeZone);
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const lastSunday = addDays(today, -(dow === 0 ? 7 : dow));
  return { start: addDays(lastSunday, -6), end: lastSunday };
}

async function renderPdf(clientName: string, period: Period, start: string, end: string, range: RangeResult, daily: Array<{ date: string; spend: number; leads: number }>) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595, 842]);
  let y = 790;
  const ink = rgb(0.1, 0.1, 0.12);
  const muted = rgb(0.4, 0.4, 0.45);

  const text = (s: string, x: number, size = 10, f: PDFFont = font, color = ink, p: PDFPage = page) =>
    p.drawText(s.length > 60 ? `${s.slice(0, 57)}...` : s, { x, y, size, font: f, color });
  const newline = (h = 16) => {
    y -= h;
    if (y < 60) {
      page = pdf.addPage([595, 842]);
      y = 790;
    }
  };

  text("Theascraft Media", 48, 10, bold, muted);
  newline(26);
  text(`${clientName} - ${period === "daily" ? "Daily" : "Weekly"} report`, 48, 18, bold);
  newline(18);
  text(start === end ? start : `${start} to ${end}`, 48, 11, font, muted);
  newline(36);

  const cards: Array<[string, string]> = [
    ["Amount spent", money(range.total.spend)],
    ["Leads", count(range.total.leads)],
    [range.total.blended ? "Cost per lead (blended)" : "Cost per lead", money(range.total.cpl)],
  ];
  cards.forEach(([label, value], i) => {
    const x = 48 + i * 170;
    page.drawText(label, { x, y: y + 16, size: 9, font, color: muted });
    page.drawText(value, { x, y, size: 15, font: bold, color: ink });
  });
  newline(40);

  const table = (title: string, headers: string[], rows: string[][], cols: number[]) => {
    text(title, 48, 12, bold);
    newline(18);
    headers.forEach((h, i) => page.drawText(h, { x: cols[i], y, size: 9, font: bold, color: muted }));
    newline(14);
    for (const r of rows) {
      r.forEach((c, i) => page.drawText(c.length > 48 ? `${c.slice(0, 45)}...` : c, { x: cols[i], y, size: 9, font, color: ink }));
      newline(14);
    }
    newline(16);
  };

  if (range.accounts.length > 1) {
    table(
      "By ad account",
      ["Account", "Spent", "Leads", "CPL"],
      range.accounts.map((a) => [a.accountName, money(a.spend), count(a.leads), money(a.cpl)]),
      [48, 300, 410, 470],
    );
  }
  table(
    "By campaign",
    ["Campaign", "Spent", "Leads", "CPL"],
    range.campaigns.length ? range.campaigns.map((c) => [c.campaignName, money(c.spend), count(c.leads), money(c.cpl)]) : [["No spend in this period", "", "", ""]],
    [48, 300, 410, 470],
  );
  if (daily.length > 1) {
    table("By day", ["Date", "Spent", "Leads"], daily.map((d) => [d.date, money(d.spend), count(d.leads)]), [48, 300, 410]);
  }

  newline(4);
  text("All figures are as reported by Meta Ads Manager.", 48, 8, font, muted);
  return Buffer.from(await pdf.save());
}

export type ReportDoc = {
  client_id: string;
  client_name: string;
  period: Period;
  start_date: string;
  end_date: string;
  totals: { spend: number | null; leads: number | null; cpl: number | null; blended: boolean };
  pdf: Buffer;
  emailed_to: string[];
  sent_at: string | null;
  created_at: string;
};

export function reportId(clientId: string, period: Period, start: string, end: string) {
  return `${clientId}_${period}_${start}_${end}`;
}

/** Builds (or rebuilds) a report and stores the PDF with it in Firestore. */
export async function buildReport(clientId: string, period: Period, start: string, end: string) {
  const clientSnap = await db().collection(C.clients).doc(clientId).get();
  if (!clientSnap.exists) throw new Error("Client not found");
  const client = clientSnap.data() as Client;
  const accounts = await accountsFor(clientId);
  const range = await fetchRangeFromMeta(
    accounts.map(({ id, name, connection_id }) => ({ id, name, connection_id })),
    start,
    end,
  );
  const daily = dailySeries(await storedRows(accounts.map((a) => a.id), ["account"], start, end));
  const pdf = await renderPdf(client.name, period, start, end, range, daily);
  if (pdf.length > 900_000) throw new Error("Report PDF is too large to store");

  const id = reportId(clientId, period, start, end);
  const ref = db().collection(C.reports).doc(id);
  const prev = await ref.get();
  await ref.set(
    {
      client_id: clientId,
      client_name: client.name,
      period,
      start_date: start,
      end_date: end,
      totals: range.total,
      pdf,
      ...(prev.exists ? {} : { emailed_to: [], sent_at: null, created_at: nowIso() }),
    },
    { merge: true },
  );
  return { id, sentAt: (prev.data()?.sent_at as string | null) ?? null, pdf, clientName: client.name, range };
}

export async function emailReport(to: string[], built: Awaited<ReturnType<typeof buildReport>>, period: Period, start: string, end: string) {
  const label = start === end ? start : `${start} to ${end}`;
  const t = built.range.total;
  const html = `
    <p>Hi,</p>
    <p>Here is the ${period} Meta Ads report for <strong>${escapeHtml(built.clientName)}</strong> (${label}).</p>
    <ul>
      <li>Amount spent: ${money(t.spend)}</li>
      <li>Leads: ${count(t.leads)}</li>
      <li>Cost per lead${t.blended ? " (blended)" : ""}: ${money(t.cpl)}</li>
    </ul>
    <p>The full report is attached and also available at <a href="${env.appUrl}/reports">${env.appUrl}/reports</a>.</p>`;
  const result = await sendEmail(to, `${built.clientName} — ${period} Meta Ads report (${label})`, html, [
    { filename: `${built.clientName}-${period}-${label}.pdf`.replace(/[^\w.-]+/g, "_"), content: built.pdf },
  ]);
  if ("sent" in result) await db().collection(C.reports).doc(built.id).update({ sent_at: nowIso(), emailed_to: to });
  return result;
}

/** Scheduler entry point: daily reports every day, weekly reports on Mondays. Idempotent per period. */
export async function sendDueReports() {
  const today = todayIn(env.reportTimezone);
  const isMonday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
  const snap = await db().collection(C.clients).where("report_frequency", "in", ["daily", "weekly"]).get();

  const results: Record<string, string> = {};
  for (const doc of snap.docs) {
    const c = doc.data() as Client;
    const period = c.report_frequency as Period;
    if (period === "weekly" && !isMonday) continue;
    const { start, end } = periodRange(period);
    try {
      const existing = await db().collection(C.reports).doc(reportId(doc.id, period, start, end)).get();
      if (existing.data()?.sent_at) {
        results[c.name] = "already sent";
        continue;
      }
      const built = await buildReport(doc.id, period, start, end);
      if (c.report_emails?.length) {
        const r = await emailReport(c.report_emails, built, period, start, end);
        results[c.name] = "sent" in r ? "sent" : `saved (email skipped: ${r.skipped})`;
      } else {
        results[c.name] = "saved (no recipients)";
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      results[c.name] = `error: ${message}`;
      await alertAdmins(`Report failed for ${c.name}`, message);
    }
  }
  return results;
}
