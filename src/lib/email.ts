import "server-only";
import { Resend } from "resend";
import { env } from "./env";

type Attachment = { filename: string; content: Buffer };

export async function sendEmail(to: string[], subject: string, html: string, attachments: Attachment[] = []) {
  if (!to.length) return { skipped: "no recipients" as const };
  if (!env.resendApiKey) {
    console.warn(`[email] RESEND_API_KEY not set; would send "${subject}" to ${to.length} recipient(s)`);
    return { skipped: "no api key" as const };
  }
  const resend = new Resend(env.resendApiKey);
  const { error } = await resend.emails.send({ from: env.emailFrom, to, subject, html, attachments });
  if (error) throw new Error(`Resend: ${error.message}`);
  return { sent: true as const };
}

export async function alertAdmins(subject: string, detail: string) {
  const body = `<p>${escapeHtml(detail)}</p><p><a href="${env.appUrl}/admin/meta">Open Meta connection settings</a></p>`;
  try {
    await sendEmail(env.adminAlertEmails, `[Theascraft tracking] ${subject}`, body);
  } catch (e) {
    console.error("[alert] failed to email admins", e);
  }
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
