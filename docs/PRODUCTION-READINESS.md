# Production readiness

What has to happen between this MVP and real customers. Items are grouped by owner. Nothing here should be read as a claim of regulatory compliance: features exist, but qualified people must review the operating model.

## 1. Features that need external access, agreements or approval

| Capability | Status in MVP | What's needed |
|---|---|---|
| Real lender submissions and status updates | Sandbox adapter only | Signed partner agreements, production API credentials and documentation, an adapter per lender, webhook secrets |
| Displaying real lender names, products and rates | Fictional lenders, illustrative rates | Written permission to display; rates entered with source URL and verification date (the admin enforces this for "verified") |
| SMS OTP and notifications | Mock provider; Twilio wiring present | Indian SMS provider with **DLT registration** (entity, sender header, templates) under TRAI rules |
| Email | Mock; Resend wiring present | Verified sending domain (SPF, DKIM, DMARC) |
| WhatsApp | Preference stored, not sent | WhatsApp Business API account, approved templates, explicit opt-in capture |
| Identity verification / KYC | Not implemented (by design) | Authorised KYC provider; consent flows; decide whether the platform or the lender performs KYC |
| Credit bureau checks | Not implemented | Bureau membership or a lender-side check; explicit consent and purpose limitation |
| Bank statement analysis / Account Aggregator | Not implemented | Account Aggregator (FIU) onboarding or a lender-side flow |
| E-signatures | Not implemented | Approved e-sign provider |
| Malware scanning | Dev heuristic; ClamAV client present | A running clamd (or a commercial scanning service) — production refuses uploads without it |
| Object storage | Local private folder | Implement the S3/R2 driver (private bucket, presigned PUT/GET, server-side encryption) |

## 2. Legal and compliance (qualified counsel)

- [ ] Operating model under RBI digital lending rules: is the platform a Lending Service Provider for its partners? Disclosures, key fact statements, cooling-off, and grievance obligations that follow.
- [ ] Digital Personal Data Protection Act, 2023 and its rules: notice content, consent manager approach, data principal rights, retention periods, breach notification, children's data.
- [ ] Retention: set `retention_until` policy per record type (currently 8 years for submitted applications and documents, 180 days for idle drafts — placeholders).
- [ ] Privacy policy, terms and grievance pages (currently marked as drafts on the site); publish Grievance Officer details.
- [ ] Partner and referral-fee disclosures on "How we earn".
- [ ] Hindi and Telugu interface strings reviewed by native speakers; decide whether legal pages need translation.

## 3. Security

- [ ] Independent penetration test and review of RLS policies.
- [ ] Replace `'unsafe-inline'` in the script CSP with nonces.
- [ ] Move OTP and lender rate limiting to a shared store (current lender limiter is in-process; OTP limits are DB-backed and fine across instances).
- [ ] Secret management: all secrets in the host's secret store; rotation runbook for `APP_SECRET` (rotating invalidates OTPs and signed links, not sessions).
- [ ] Separate dev / staging / production databases, roles and secrets.
- [ ] Encrypted backups with tested restore (point-in-time recovery on managed Postgres).
- [ ] Encryption at rest for the database and object storage (provider setting).
- [ ] Monitoring and alerting: failed notifications, failed lender submissions, rejected webhooks, 5xx rates.
- [ ] Incident response runbook and contacts.
- [ ] Staff onboarding: least-privilege roles, quarterly access review (roles page + audit log).

## 4. Engineering

- [ ] Deployment target chosen. On Cloudflare: OpenNext adapter, Hyperdrive for Postgres, R2 storage driver, Cron Trigger calling the jobs. On a VM/container: persistent volume for storage, cron for jobs.
- [ ] CI: `pnpm turbo run check-types lint build --force`, `pnpm test` against an ephemeral Postgres, E2E against a preview deployment.
- [ ] Real lender adapters with contract tests against their sandboxes.
- [ ] Document transfer to lenders (adapter method exists; not called yet).
- [ ] Data export (DPDP access request) — request type exists in the schema, no self-service UI yet.
- [ ] Translate remaining customer-facing strings (wizard field labels and account pages are English-only today).
- [ ] Load test the upload path and the dashboard queries.

## 5. Verified in this MVP

- 38 unit tests for EMI, schedules, prepayment, eligibility (including age and LTV boundaries), balance transfer, planners, comparison and formatting.
- 33 integration tests against Postgres with RLS active: cross-customer isolation, role visibility (support can't see documents, partner managers can't see applications, loan officers limited to their queue), internal notes hidden from customers, append-only audit log, lender-only decision statuses, OTP hashing/lockout/expiry/rate limits, sessions, upload type/size/malware/token checks, signed downloads, idempotent submission, duplicate detection, full sandbox lifecycle, webhook signature, staleness and replay handling, withdrawal, notification dedupe and opt-in.
- 23-step browser journey with axe accessibility checks (no serious or critical violations on the pages checked), mobile layout check at 390 px, customer blocked from the operations portal.
