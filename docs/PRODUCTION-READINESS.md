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

| "Considers low credit scores" flag | Set on fictional demo products only | Set only when a partner confirms in writing that it lends to low or thin credit profiles |
| Farm land loans | Application flow and checklist | Partners that actually offer land purchase loans in each state; most such schemes are for farmers |
| MSME schemes (CGTMSE, Mudra) | Explained in content only | Lender partners that originate under these schemes |

## 2. Legal and compliance (qualified counsel)

- [ ] Operating model under RBI digital lending rules: is the platform a Lending Service Provider for its partners? Disclosures, key fact statements, cooling-off, and grievance obligations that follow.
- [ ] Digital Personal Data Protection Act, 2023 and its rules: notice content, consent manager approach, data principal rights, retention periods, breach notification, children's data.
- [ ] Retention: set `retention_until` policy per record type (currently 8 years for submitted applications and documents, 180 days for idle drafts — placeholders).
- [ ] Privacy policy, terms and grievance pages (currently marked as drafts on the site); publish Grievance Officer details.
- [ ] Partner and referral-fee disclosures on "How we earn".
- [ ] Review the low credit score page and the "considers low scores" marketing for fair-practice and advertising rules; no approval may be implied.
- [ ] Personal and MSME loans: Key Fact Statement and APR disclosure obligations sit with the lender, but confirm what the platform must show before referral.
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

- 44 unit tests for EMI, eligibility for personal, plot and farm land loans, schedules, prepayment, eligibility (including age and LTV boundaries), balance transfer, planners, comparison and formatting.
- 49 integration tests against Postgres with RLS active, including every new loan type end to end, business-details privacy, per-type document checklists, amount and tenure limits per type, and the low-score staff filter. Also: cross-customer isolation, role visibility (support can't see documents, partner managers can't see applications, loan officers limited to their queue), internal notes hidden from customers, append-only audit log, lender-only decision statuses, OTP hashing/lockout/expiry/rate limits, sessions, upload type/size/malware/token checks, signed downloads, idempotent submission, duplicate detection, full sandbox lifecycle, webhook signature, staleness and replay handling, withdrawal, notification dedupe and opt-in.
- 28-step browser journey, including a personal loan applied for with a low score and the staff low-score filter, with axe accessibility checks (no serious or critical violations on the pages checked), mobile layout check at 390 px, customer blocked from the operations portal.
