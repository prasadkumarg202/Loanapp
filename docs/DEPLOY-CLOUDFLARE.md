# Deploying LoanApp to Cloudflare Workers (database on AapStack)

Status on 2026-12-28:

| Part | State |
|---|---|
| Database tables in AapStack project **Loanapp** (schema `project_loanapp`) | **Done**: 9 migrations, 43 tables, row-level security forced on all 39 data tables, demo lender catalogue loaded |
| App builds for Cloudflare Workers (OpenNext) | **Done and tested locally** in Cloudflare's runtime (workerd): pages, database via the Hyperdrive binding, cron jobs (including automatic search-engine notifications), SEO |
| Deployed to your Cloudflare account | **Preview live** at https://loanapp.prasadkumar-g202.workers.dev (Worker `loanapp`, built by Cloudflare from GitHub `prasadkumarg202/Loanapp`, branch `main`). No database yet, hidden from search engines |

## The preview that is live now

- Every push to `main` rebuilds and redeploys automatically (Workers Builds).
- Build command `pnpm --filter @loanapp/web cf:build`; deploy command `cd apps/web && npx opennextjs-cloudflare deploy -c wrangler.preview.jsonc`; root `/`.
- `wrangler.preview.jsonc` has no database, R2 or cron, and sets `SITE_NOINDEX=true`. Every response carries `X-Robots-Tag: noindex`, robots.txt blocks everything, and nothing is sent to IndexNow.
- Home, calculators, planners, loan pages and guides work. Compare and rates show "couldn't be loaded" messages. Sign-in, apply and admin need the database.

## Connecting the AapStack database (your server)

Postgres runs inside Docker at `172.20.0.7:5432`. The tunnel keeps it private: no port is opened on the internet.

1. **Tunnel.** Cloudflare dashboard → Zero Trust → Networks → Tunnels → Create a tunnel (Cloudflared) → name it `aapstack-db`. Choose Docker and copy the run command it shows. Run it on the AapStack server **attached to the same Docker network as Postgres**, e.g. `docker run -d --restart unless-stopped --network <aapstack-network> cloudflare/cloudflared:latest tunnel --no-autoupdate run --token <token from the dashboard>` (`docker network ls` shows the network name). Type the token into your server's terminal yourself; don't paste it into chat.
2. **Public hostname for the tunnel.** In the tunnel's Published application routes, choose one of your Cloudflare domains, e.g. `db-loanapp.<your-domain>`. Set Service type **TCP**, URL **`172.20.0.7:5432`** (or the Postgres container's name with `:5432`).
3. **Hyperdrive.** Storage & Databases → Hyperdrive → Create configuration → connect to a **private database** (Cloudflare Tunnel). The dashboard can create the Access application and service token for you. Choose the tunnel hostname, then enter database `user`, `password` and `database name` from AapStack (Settings → Database → Show connection details), typed straight into Cloudflare's form. Leave the port empty.
4. Put the Hyperdrive **ID** into `apps/web/wrangler.jsonc` (replacing `REPLACE_WITH_HYPERDRIVE_ID`).
5. Enable **R2** and create the `loanapp-documents` bucket. Then, in the Worker → Settings → Variables and Secrets, add the secrets `APP_SECRET` and `JOBS_SECRET` (random 64-hex values).
6. Switch the Worker's deploy command to the full config: `cd apps/web && npx opennextjs-cloudflare deploy` (Settings → Build). Push to `main` or click Retry build.
7. When you have the real domain: set `NEXT_PUBLIC_SITE_URL` in `apps/web/.env.production` and attach the domain (Worker → Domains). The full `wrangler.jsonc` doesn't set `SITE_NOINDEX`, so the site becomes indexable.

Unverified: AapStack's Postgres has SSL off. Cloudflare's guide doesn't say Hyperdrive needs database TLS when the connection comes through a tunnel. If Hyperdrive refuses the connection, turn on SSL in AapStack's Postgres.

## Before you go live: four things that block a working production site

1. **AapStack's Postgres is not reachable from the internet** (see "Connecting the AapStack database" above). It listens on a private Docker address (`172.20.0.7:5432`, SSL off). Cloudflare can't connect to it as it is. Pick one:
   - **Cloudflare Tunnel (recommended):** run `cloudflared` on the AapStack server and create Hyperdrive "over Access". The database never gets a public port. See Cloudflare's guide *Connect to a private database using Tunnel* (Hyperdrive docs).
   - Or publish PgBouncer/Postgres with TLS on a public host and firewall it to Cloudflare. This is weaker; only do it if you can't run a tunnel.
2. **R2 is not enabled on your Cloudflare account.** Dashboard → R2 → enable (free tier available). Document uploads are stored there.
3. **Sign-in needs a real SMS provider.** Production never shows OTP codes on screen. Set up Twilio (with DLT-registered sender and template for India) and set the `SMS_PROVIDER`, `TWILIO_*` and `NOTIFICATIONS_MODE=live` values. Until then nobody can sign in on the live site, including admins.
4. **Uploads need a malware scanner.** Production rejects documents unless `CLAMAV_HOST` points at a clamd server the Worker can reach (for example ClamAV on the same server as AapStack, behind the tunnel). Until then the document step will fail.

## One-time setup (on your computer, in `apps/web`)

```bash
pnpm install
npx wrangler login                       # opens the browser; sign in to Cloudflare

# Private bucket for documents (after enabling R2)
npx wrangler r2 bucket create loanapp-documents

```

**Hyperdrive:** Cloudflare dashboard → Storage & Databases → Hyperdrive → Create configuration, name it `loanapp-db`. Paste the AapStack connection string (Settings → Database → Show connection details) straight into Cloudflare's form, or choose the Tunnel/Access option from step 1. Don't put the string in a file, a terminal command or chat.

Copy the configuration **ID** it shows into `apps/web/wrangler.jsonc` (replace `REPLACE_WITH_HYPERDRIVE_ID`). The id is not a secret.

Secrets: each command prompts for the value. Generate random values with `openssl rand -hex 32`.

```bash
npx wrangler secret put APP_SECRET        # 64 random hex characters
npx wrangler secret put JOBS_SECRET       # 64 random hex characters, used by the 15-minute cron
npx wrangler secret put TWILIO_ACCOUNT_SID
npx wrangler secret put TWILIO_AUTH_TOKEN
npx wrangler secret put TWILIO_FROM
# optional email
npx wrangler secret put RESEND_API_KEY
```

Public settings are baked in at build time. Create `apps/web/.env.production.local` (git-ignored) with:

```
NEXT_PUBLIC_SITE_URL=https://your-domain.in
NEXT_PUBLIC_BRAND_NAME=YourBrand
NEXT_PUBLIC_SUPPORT_EMAIL=support@your-domain.in
NEXT_PUBLIC_LEGAL_ENTITY=Your Registered Company Pvt Ltd
```

Non-secret runtime settings are in `wrangler.jsonc` → `vars`. When SMS is ready, change `NOTIFICATIONS_MODE` to `live` and `SMS_PROVIDER` to `twilio` there.

## Build and deploy

```bash
pnpm turbo run check-types lint build --force    # from the repo root, must show 0 cached
cd apps/web
pnpm cf:deploy
```

`cf:deploy` runs `scripts/cf-build.mjs`, then deploys. The wrapper exists because OpenNext otherwise copies every local `.env*` file into the Worker. That would include development database passwords and `OTP_DEV_ECHO=true`, so the wrapper empties those values and stops the build if any remain. Production settings come only from `wrangler.jsonc` vars and `wrangler secret put`.

Then attach your domain: Cloudflare dashboard → Workers → loanapp → Settings → Domains & Routes.

## First administrator

Sign-in creates the account. Once SMS works, sign in once on the live site with your mobile number. Then, in the AapStack SQL editor:

```sql
begin;
set local search_path = project_loanapp, public;
select set_config('app.system', 'on', true);
insert into user_roles (user_id, role)
select id, 'super_admin' from profiles where phone = '+91XXXXXXXXXX';
commit;
```

After that, grant other staff roles (including **SEO manager**) from Admin → Staff and privacy.

## Updating the database later

New migrations are in `packages/db/migrations`. For AapStack, render the SQL for the project schema and paste it into the SQL editor:

```bash
cd packages/db
DB_MODE=single-role DB_SCHEMA=project_loanapp pnpm -s bundle > /tmp/all.sql   # whole schema, for an EMPTY project
```

For an existing project, run only the new migration files (the `schema_migrations` table shows which are applied). If AapStack's Postgres becomes reachable through the tunnel, you can instead run `DB_MODE=single-role DB_SCHEMA=project_loanapp DATABASE_OWNER_URL=... pnpm db:migrate` from your machine.

## Schema name

AapStack names project schemas `project_<slug>` and its project role can't rename them. To use `loanapp` instead, change AapStack's project-creation code, then run `ALTER SCHEMA project_loanapp RENAME TO loanapp;` as an admin, update the role's `search_path` and AapStack's record of the schema. Then set `DB_SCHEMA=loanapp` in `wrangler.jsonc`. No app code changes are needed.

## Security notes (single-role database)

AapStack gives one database role per project, so the app connects as the schema owner. To keep the protections of the original two-role design:
- row-level security is **forced** on the owner, so the same policies apply;
- policy helper functions read small "shadow" tables kept in sync by triggers;
- AapStack's REST/GraphQL gateway roles have no grants on these tables. Use the app, not AapStack's auto-generated REST API, for this data.

The trade-off: the connected role owns the tables, so a SQL-injection bug could switch RLS off. All queries are parameterised. Still, keep this in mind when reviewing new code, and move to a separate non-owner role if AapStack adds that option.
