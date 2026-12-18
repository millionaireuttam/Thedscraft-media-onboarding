import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const env = {
  get appUrl() {
    return required("APP_URL").replace(/\/$/, "");
  },
  get metaAppId() {
    return required("META_APP_ID");
  },
  get metaAppSecret() {
    return required("META_APP_SECRET");
  },
  get metaWebhookVerifyToken() {
    return required("META_WEBHOOK_VERIFY_TOKEN");
  },
  /** Facebook Login for Business configuration ID (optional; falls back to a scope list). */
  get metaLoginConfigId() {
    return process.env.META_LOGIN_CONFIG_ID || "";
  },
  get metaGraphVersion() {
    return process.env.META_GRAPH_VERSION || "v24.0";
  },
  get tokenEncryptionKey() {
    return required("TOKEN_ENCRYPTION_KEY");
  },
  get cronSecret() {
    return required("CRON_SECRET");
  },
  get resendApiKey() {
    return process.env.RESEND_API_KEY || "";
  },
  get emailFrom() {
    return process.env.EMAIL_FROM || "Theascraft Reports <reports@example.com>";
  },
  get adminAlertEmails(): string[] {
    return list(process.env.ADMIN_ALERT_EMAILS);
  },
  /** Emails that become admin on first sign-in, so the first admin can get in. */
  get bootstrapAdminEmails(): string[] {
    return list(process.env.BOOTSTRAP_ADMIN_EMAILS);
  },
  get reportTimezone() {
    return process.env.REPORT_TIMEZONE || "Asia/Kolkata";
  },
};

function list(v: string | undefined) {
  return (v || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}
