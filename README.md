# Theascraft Media Tracking

Connects to Meta once, then captures **spend, leads and CPL** every hour, exactly as Meta reports them, plus every lead-form submission in real time. Admins see everything, sales see the lead inbox, and clients see only their own numbers and reports.

Stack: Next.js 16 (App Router, Cache Components) · Firebase (Firestore, Auth) · Resend. Runs on this PC at http://localhost:3000, or on Vercel.

## How it fits together

| Piece | Where |
|---|---|
| Firestore rules (deny all browser access) and indexes | `firestore.rules`, `firestore.indexes.json` |
| Firebase server access, collections | `src/lib/firebase/admin.ts` |
| Email-link sign-in → session cookie | `src/app/login`, `src/app/auth/finish`, `src/app/api/auth/session` |
| Built-in scheduler (when running on a PC) | `src/instrumentation.ts`, `src/lib/scheduler.ts`, `src/lib/jobs.ts` |
| Meta login (OAuth), account/Page picker | `src/app/api/meta/connect`, `callback`, `src/app/(app)/admin/meta/select` |
| Hourly sync worker | `src/app/api/cron/sync` → `src/lib/meta/sync.ts` |
| Nightly re-check of last 3 days, missed-lead catch-up, token-expiry warning | `src/app/api/cron/nightly` |
| Lead webhook (signature-verified) | `src/app/api/meta/webhook` → `src/lib/meta/leads.ts` |
| Dashboard (range totals asked from Meta directly) | `src/lib/insights.ts`, `src/app/(app)/dashboard` |
| Lead inbox + CSV export | `src/app/(app)/leads`, `src/app/api/leads/export` |
| PDF reports (daily / weekly, emailed + stored in Firestore) | `src/lib/reports.ts` |
| Failure emails to admins | `src/lib/email.ts` (`alertAdmins`) |

### What is captured

- **Spend**: Meta `spend`.
- **Leads**: the `lead` action from `actions` (Meta's combined form + website leads, the same as the Ads Manager *Leads* column). Falls back to the form-lead or pixel-lead action only if an account doesn't report the combined value.
- **CPL**: the matching entry in `cost_per_action_type`.

Stored per day for every account, campaign, ad set and ad (`insights_daily`), along with the raw `actions` JSON for audit. For a date range, the dashboard and reports ask Meta for that range directly, so the CPL matches Ads Manager. **One exception:** when a view covers several ad accounts, Meta has no cross-account CPL. The headline then shows spend ÷ leads and is labelled *blended*. Each account's own CPL is still Meta's.

### Security

- The browser never reads Firestore directly: `firestore.rules` denies all access, and every page and action reads data on the server with the Firebase Admin SDK after checking the user's role (`src/lib/dal.ts`). Client users are always limited to their own client.
- Meta user and Page tokens are encrypted with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) before they are stored.
- Graph calls send the token in a header and add `appsecret_proof`.
- Sign-in is Continue with Google or email + password (Firebase Auth), exchanged for a 14-day httpOnly session cookie. Only verified emails an admin has added (or `BOOTSTRAP_ADMIN_EMAILS`) get a session; password accounts must confirm their email first.
- Webhook POSTs are rejected unless `X-Hub-Signature-256` matches. Cron routes require `CRON_SECRET`.

## Setup (Firebase project `thedscraft-media-onboarding`)

Already done: web app registered, Firestore created in asia-south1 with rules and indexes deployed, Email/Password auth enabled, `.env.local` filled in.

Still to do:
1. **Authorized domains**: Firebase console → Authentication → Settings → Authorized domains must list `localhost` (for this PC) and `theascraft-media-tracking.vercel.app`. Google and Email/Password sign-in are already enabled.
2. **Server key**: Firebase console → Project settings → Service accounts → *Generate new private key*. Save the file as `firebase-service-account.json` in this folder. Never share or commit it.
3. **Sign in** at http://localhost:3000 with an email in `BOOTSTRAP_ADMIN_EMAILS`. That account becomes admin.
4. **Meta app** (developers.facebook.com, type *Business*), then put `META_APP_ID` and `META_APP_SECRET` in `.env.local`:
   - Facebook Login for Business, redirect URI `APP_URL/api/meta/callback`.
   - Permissions used: `ads_read`, `leads_retrieval`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`, `business_management`.
   - Real-time lead webhooks need a public HTTPS URL (`APP_URL/api/meta/webhook`, verify token `META_WEBHOOK_VERIFY_TOKEN`). On a PC there is none, so the hourly job fetches new leads instead.
5. **Email** (optional): a Resend API key in `RESEND_API_KEY` enables report emails and failure alerts.

### Firestore usage

The free Spark plan allows 20,000 writes per day. Hourly syncs write only account and campaign rows; ad set and ad rows are written nightly. A first 90-day backfill of several accounts at ad level can exceed the daily free limit. If that happens, the sync resumes the next day, or you can switch to the pay-as-you-go Blaze plan.

## Running on this PC

The app runs at **http://localhost:3000** and starts automatically when you log in to Windows (a shortcut in your Startup folder runs `start-app-hidden.vbs`). If it crashes, it restarts on its own.

- `start-app.cmd`: start it manually.
- `stop-app.cmd`: stop it.
- `logs\server.log`: server output.
- `install-autostart.ps1`: re-create the Startup shortcut. To turn auto-start off, delete *Theascraft Media Tracking* from `shell:startup`.

After changing code or `.env.local`, run `npm run build`, then `stop-app.cmd` and `start-app.cmd`.

## Development

```powershell
npm install
npm run dev
```

`npm run build` type-checks and builds. `npm run lint` runs ESLint.
