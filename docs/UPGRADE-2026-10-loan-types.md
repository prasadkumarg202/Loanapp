# Upgrade: personal, MSME, plot and farm land loans

This release adds four loan types, a self-declared credit profile, business and land details, and a low-credit-score route. It needs one new database migration. Nothing in the existing data changes meaning.

## 1. Check for demo staff accounts first (important)

Earlier versions of `pnpm db:seed` created demo staff accounts — including a **super administrator** — on fixed mobile numbers (`+919000000010` to `+919000000016`) in whatever database it was pointed at. If you ever ran the seed against your production database, anyone who holds one of those numbers could receive the login code by SMS.

Run this against production with the owner connection:

```sql
select p.phone, r.role from user_roles r join profiles p on p.id = r.user_id
where p.phone between '+919000000001' and '+919000000016';
```

If it returns rows, remove them:

```sql
delete from user_roles where user_id in (
  select id from profiles where phone between '+919000000001' and '+919000000016');
update auth_sessions set revoked_at = now() where revoked_at is null and user_id in (
  select id from profiles where phone between '+919000000001' and '+919000000016');
```

Then grant roles to your real staff from **Operations → Staff and privacy**. The seed now skips demo staff unless the database host is `localhost` or `SEED_DEMO_USERS=true`.

## 2. Back up, then migrate

```bash
# with DATABASE_OWNER_URL pointing at production, from the repo root
pnpm db:migrate
```

This applies `0005_more_loan_types.sql`. It only widens check constraints and adds columns and one table (`business_details`, with row-level security). It runs in a single transaction and is safe on a live database, though it briefly locks `applications`, `property_details` and `lender_products` while the constraints are swapped.

Take a backup or snapshot first. There is no automatic down-migration. To roll back the app, redeploy the previous build — the old code ignores the new columns — but leave the schema in place.

## 3. Products

The new loan types need products to compare. Either:

- add your real partners' products in **Operations → Lenders and rates** (and tick "considers low scores" only when the lender has confirmed it in writing), or
- for a demo environment only, run `pnpm db:seed` to add the fictional illustrative products. It adds products it hasn't added before and never touches existing ones.

## 4. Deploy the app

Build with `pnpm turbo run check-types lint build --force` and deploy as before. No new environment variables are required. The optional `SEED_DEMO_USERS` only affects the seed script.

## What users will notice

- "Home loans" in the top navigation is now "Loans", leading to a hub of all loan types.
- The application asks for a credit score range in the loan step. Drafts started before this release will ask for it when the customer next saves that step.
- The data-processing consent wording changed from "home loan application" to "loan application" (version `2026-10-v2`). Existing consent records keep their original version and text hash.
