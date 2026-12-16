# Theascraft Media Tracking

Connects to Meta once, then captures **spend, leads and CPL** every hour, exactly as Meta reports them, plus every lead-form submission in real time. Admins see everything, sales see the lead inbox, and clients see only their own numbers and reports.

Stack: Next.js 16 (App Router, Cache Components) · Firebase (Firestore, Auth) · Resend. Live at **https://theascraft-media-tracking.vercel.app** (Vercel, Mumbai region). Code: GitHub `millionaireuttam/Thedscraft-media-onboarding`; deploy from the `main` branch.

## How it fits together

| Piece | Where |
|---|---|
| Firestore rules (deny all browser access) and indexes | `firestore.rules`, `firestore.indexes.json` |
| Firebase server access, collections | `src/lib/firebase/admin.ts` |
| Google / email+password sign-in → session cookie | `src/app/login`, `src/app/api/auth/session` |
| Schedules: hourly sync via GitHub Actions, nightly + reports via Vercel Cron | `.github/workflows/hourly-sync.yml`, `vercel.json`, `src/lib/jobs.ts` |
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

## Setup

Already done: Firebase web app, Firestore (asia-south1) with rules and indexes, Google and Email/Password sign-in, Vercel project with the Firebase settings and server key.

Vercel environment variables (Project → Settings → Environment Variables): `NEXT_PUBLIC_FIREBASE_*`, `APP_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `BOOTSTRAP_ADMIN_EMAILS`, `ADMIN_ALERT_EMAILS`, and later `META_APP_ID`, `META_APP_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`. After changing any of them, redeploy.

Still to do:
1. **Hourly sync**: GitHub repo → Settings → Secrets and variables → Actions → *New repository secret* `CRON_SECRET`, same value as in Vercel. The *Hourly Meta sync* workflow then calls the site every hour.
2. **Meta app** (developers.facebook.com, type *Business*), then add `META_APP_ID` and `META_APP_SECRET` in Vercel:
   - Facebook Login for Business, redirect URI `https://theascraft-media-tracking.vercel.app/api/meta/callback`.
   - Webhooks → Page → callback `https://theascraft-media-tracking.vercel.app/api/meta/webhook`, verify token `META_WEBHOOK_VERIFY_TOKEN`, subscribe to `leadgen`.
   - Permissions used: `ads_read`, `leads_retrieval`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`, `business_management`.
3. **Email** (optional): `RESEND_API_KEY` enables report emails and failure alerts.

### Firestore usage

The free Spark plan allows 20,000 writes per day. Hourly syncs write only account and campaign rows; ad set and ad rows are written nightly. A first 90-day backfill of several accounts at ad level can exceed the daily free limit. If that happens, the sync resumes the next day, or you can switch to the pay-as-you-go Blaze plan.

## Development (optional)

Copy `.env.example` to `.env.local` and fill it in, then:

```powershell
npm install
npm run dev
```

`npm run build` type-checks and builds. `npm run lint` runs ESLint.
