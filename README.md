# LoanApp — home loan comparison and application platform (MVP)

An independent, mobile-first loan platform for India: home loans, plot loans, farm land loans, loans against property, personal loans and MSME business loans. Customers estimate EMI and eligibility, compare lenders on identical assumptions, apply once through a resumable 10-step application, upload documents securely, and follow every step until the lender decides. Applicants with low or no credit scores can say so and are pointed to lenders that consider them. Operations staff work applications through a role-protected portal.

"LoanApp" is a placeholder brand. Set `NEXT_PUBLIC_BRAND_NAME` to rename it everywhere.

> **Status: functional MVP, not production-ready.** All lenders are fictional and all rates are illustrative. Legal pages are drafts. See [docs/PRODUCTION-READINESS.md](docs/PRODUCTION-READINESS.md) before any launch.

## What's in the box

| Area | What works |
|---|---|
| Loan types | Home purchase, construction, plot + construction, renovation, balance transfer, top-up; plot purchase; agricultural land; loan against property; personal; MSME business. Step 6 of the application adapts: property, plot, land (area, agriculturist status), what a personal loan is for, or business details (Udyam, GST, turnover). |
| Low credit scores | Self-declared score band and history in the application (never presented as a bureau result), a "considers low scores" flag on products, comparison and staff filters, and a guide covering report disputes, realistic options and scam warnings |
| Public site | Homepage with live repayment sheet, loans hub, 12 loan landing pages, applicant guides (salaried, self-employed, NRI), 7 education guides, FAQ, rates and charges, documents checklist builder, contact, legal drafts, sitemap, robots, structured data |
| Calculators | EMI with month/year amortization, chart and CSV download; prepayment simulator (reduce tenure vs reduce EMI); indicative eligibility for home, personal, plot, farm land and property loans with every step of the working shown; balance transfer with break-even; property cost planner; down-payment savings planner |
| Comparison | Every product priced on the same amount, tenure and fee assumptions; sort by total cost, EMI, fees or rate; data status, verification date and source per product |
| Customer | OTP sign-in, 10-step resumable application with autosave and duplicate detection, document upload with versioning, consent records, idempotent submission, timeline showing who acts next, tasks, support tickets, notification preferences, consent withdrawal, account deletion request |
| Operations | Dashboard (stages, funnel, partner volume, referrals, backlog, failures), queue with search and date presets, application workbench (completeness, document review, stage changes, information requests, owner assignment, internal notes, send to lender, audit trail), lenders and rate history, tickets, audit log, staff roles, privacy requests, integration health |
| Integration | Lender adapter interface with timeouts, retries, idempotency keys, rate limiting, correlation IDs and signed webhooks; a clearly labelled sandbox lender; replay-safe webhook processing |
| Languages | English, Hindi, Telugu for interface strings (Hindi and Telugu need native-speaker review) |

## Architecture

```
loanapp/
├─ apps/web/                 Next.js 16 (App Router) + React 19 + Tailwind 4
│  ├─ src/app/(site)/        public site, sign-in, application wizard, customer account
│  ├─ src/app/admin/         operations portal
│  ├─ src/app/api/           uploads, signed downloads, lender webhooks, CSV export
│  ├─ src/server/            services: auth, applications, documents, storage,
│  │                         notifications, lenders, admin, jobs (server-only)
│  ├─ src/components/        UI kit, calculators, wizard, account, admin
│  ├─ tests/                 integration tests against a real Postgres (RLS on)
│  └─ e2e/run.mjs            browser journey with axe accessibility checks
├─ packages/finance/         pure TypeScript calculation engine (decimal.js) + unit tests
└─ packages/db/              SQL migrations, RLS policies, migration runner, seed
```

Financial maths lives only in `packages/finance`; UI components call it, never re-implement it. Data access goes through service modules that run every query inside a transaction carrying the user's identity, so **Postgres row-level security is the security boundary**, not the UI. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Requirements

- Node.js 22+ and pnpm 10 (`corepack enable`)
- PostgreSQL 15+ (16 tested). Local install, Docker, or a managed Postgres (Supabase, Neon, RDS…)

## Set up locally

1. **Install**
   ```bash
   pnpm install
   ```

2. **Create two database roles and a database.** The app connects as a role that does *not* own the tables, which is what makes RLS apply. Run as a Postgres superuser (choose your own passwords):
   ```sql
   create role loanapp_owner login password 'choose-owner-password' createdb;
   create role loanapp_app   login password 'choose-app-password' nosuperuser noinherit;
   create database loanapp      owner loanapp_owner;
   create database loanapp_test owner loanapp_owner;  -- for integration tests
   ```

3. **Configure environment.** Copy the templates and fill in values on your machine — never paste secrets into chats, tickets or commits:
   ```bash
   cp .env.example .env                       # used by migrations and seed
   cp apps/web/.env.example apps/web/.env.local
   ```
   Generate `APP_SECRET` locally, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

4. **Migrate and seed**
   ```bash
   pnpm db:migrate      # applies packages/db/migrations in order, refuses edited migrations
   pnpm db:seed         # fictional lenders and illustrative products; demo staff only on localhost
   # pnpm db:reset      # drop + migrate + seed (refuses anything that looks like production)
   ```

5. **Run**
   ```bash
   pnpm dev             # http://localhost:3000
   ```

### Demo sign-ins (development only)

`pnpm db:seed` creates these accounts only when the database host is `localhost` (or `SEED_DEMO_USERS=true`). They use well-known numbers, so never create them in a shared or production database.

With `OTP_DEV_ECHO=true`, the sign-in page shows the code on screen instead of sending an SMS. This flag is refused when `NODE_ENV=production`.

| Mobile | Role |
|---|---|
| 9000000001 | Customer (any other number also creates a customer) |
| 9000000010 | Super administrator |
| 9000000011 | Operations manager |
| 9000000012 | Loan application officer |
| 9000000013 | Document reviewer |
| 9000000014 | Partner manager |
| 9000000015 | Customer support agent |
| 9000000016 | Read-only auditor |

To see the whole lifecycle: apply as a customer, then as the operations manager move it to *Verification in progress*, *Send to lender* (goes to the sandbox lender), and use *Sandbox lender* on the application page to deliver signed status updates.

## Build and checks

```bash
pnpm turbo run check-types lint build --force   # all packages, no cache
pnpm test                                      # 44 finance unit tests + 62 web integration tests
```

Integration tests reset and use `loanapp_test` (override with `TEST_DATABASE_URL` / `TEST_DATABASE_OWNER_URL`; the setup refuses database names without "test").

**End-to-end browser test** — run against a dev server with `OTP_DEV_ECHO=true` and a seeded development database:
```bash
npx playwright install chromium        # once
pnpm dev                               # in another terminal
BASE_URL=http://localhost:3000 pnpm --filter @loanapp/web test:e2e
```
Screenshots land in `apps/web/e2e/output/`. The run signs in several times, so repeated runs within an hour will hit the OTP rate limit from one IP (10 codes per hour) — that's intended behaviour; clear `auth_otp_challenges` in your dev database to reset it.

## Background jobs

```bash
pnpm --filter @loanapp/web jobs
```
Retries failed notifications, sends opt-in draft reminders (at most weekly), and purges records past their retention date. Run it every 15 minutes from cron or a scheduler.

## Upgrading a deployed instance

See [docs/UPGRADE-2026-10-loan-types.md](docs/UPGRADE-2026-10-loan-types.md) for the release that added personal, MSME, plot and farm land loans.

## SEO from the admin panel

Admin → **SEO and indexing** (roles: Super administrator, SEO manager): per-page titles, descriptions, keywords, extra content and FAQs, keyword landing pages, a live SEO checker, sitemap/robots, Search Console verification, and automatic IndexNow notifications that queue changes and retry by themselves after rate limits (429). See [docs/SEO-ADMIN.md](docs/SEO-ADMIN.md).

## Deployment

**Cloudflare Workers with the database on AapStack**: see [docs/DEPLOY-CLOUDFLARE.md](docs/DEPLOY-CLOUDFLARE.md). The AapStack tables are created. The Worker build is tested locally in Cloudflare's runtime. It isn't deployed yet: the AapStack database must first be reachable from Cloudflare (Cloudflare Tunnel), and R2, SMS and a malware scanner are needed for sign-in and uploads.

Database modes:
- `DB_MODE=standard` (default): separate owner and app roles, schema `public`.
- `DB_MODE=single-role` with `DB_SCHEMA=<schema>`: hosts like AapStack that give one role per project schema. RLS is forced on the owner, and gateway roles are locked out.

Secrets (`APP_SECRET`, `JOBS_SECRET`, database URLs, provider keys) go into the host's secret store (`wrangler secret put`), never into files in the repo or `NEXT_PUBLIC_*` variables. More in [docs/PRODUCTION-READINESS.md](docs/PRODUCTION-READINESS.md).
