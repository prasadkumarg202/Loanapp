# Architecture and security model

## Request flow

```
Browser ──► Next.js server component / server action / route handler
              │  (validates input with zod, checks role permission map)
              ▼
           service module (src/server/**)  ── audit() on every state change
              │
              ▼
           withTx({ userId | system, statusSource }, fn)
              │  BEGIN; set_config('app.user_id', …, true); …
              ▼
           PostgreSQL as role loanapp_app  ──► RLS policies decide every row
```

The app role never owns tables, so RLS cannot be bypassed by a forgotten `WHERE` clause. Ownership checks in services exist for clearer errors, not as the boundary.

## Identity and sessions

- Sign-in is by SMS OTP. Only an HMAC of `phone:code` (keyed with `APP_SECRET`) is stored; codes expire after 10 minutes and lock after 5 wrong attempts.
- Rate limits: 3 codes per number per 15 minutes; 10 per IP-hash per hour.
- Sessions are 32-byte random tokens in an `httpOnly`, `SameSite=Lax` cookie (`__Host-` prefixed in production). Only the SHA-256 of the token is stored. Sliding 7-day expiry; sign-out revokes server-side.
- **Why not Supabase Auth?** The brief allowed Supabase Auth "if configured"; it wasn't, and SMS OTP needs a provider either way. The `app.current_user_id()` SQL function is the single seam: on Supabase it can be redefined to return `auth.uid()` and the policies keep working.

## Row-level security summary

| Who | Applications & child data | Documents | Internal notes | Audit log |
|---|---|---|---|---|
| Customer | Own only | Own only | Never | No |
| Loan officer | Assigned to them, or unassigned queue | Assigned only | Yes | No |
| Document reviewer | All (read) | All, can review | Yes | No |
| Support agent | All (read) | **No** | Yes (read) | No |
| Operations manager / super admin | All | All | Yes | Yes |
| Partner manager | **None** | No | No | No |
| Auditor | All (read) | All (read) | Yes (read) | Yes |
| Anonymous | None | None | — | — |

`app.is_system()` is set only by server-side code paths with no user (OTP, webhooks, notifications, jobs).

## Guarantees enforced in the database

- **Lender decisions can't be fabricated.** A trigger rejects any change to `lender_review`, `approved`, `declined` or `disbursed` unless the transaction is marked `status_source = 'lender'`, which only the verified-webhook path sets.
- **Audit log is append-only.** Update and delete raise an error, even for the owner role.
- **One open draft per customer per loan purpose** (partial unique index); submission is idempotent on a client-generated key.
- **Webhook events are stored once** (`provider, event_id` unique); replays are acknowledged and ignored.
- **One lender submission per application and partner**, keyed by an idempotency key also sent to the lender.

## Application lifecycle

```
draft ─► submitted ─► documents_pending ⇄ documents_received ─► verification_in_progress
          (customer)    (platform, from the checklist)              (staff)
                                                                        │ send to lender (staff → platform)
                                                                        ▼
            lender_review ◄── submitted_to_lender ──► additional_info_requested
                 │                (lender webhooks only from here on)
                 ▼
          approved ─► disbursed            declined
Any active stage ─► withdrawal_requested (customer) ─► withdrawn (staff)
```
Allowed transitions per actor are in `src/server/applications/state.ts`.

## Documents

1. Client asks for an **upload intent**: a 5-minute HMAC token bound to user, application and document type (the equivalent of a presigned URL).
2. Upload route checks Fetch Metadata / Origin (CSRF), size (10 MB), **file type by magic bytes** (PDF, JPEG, PNG — never by name or declared MIME), then scans.
3. Scanner: ClamAV (`clamd` INSTREAM) when `CLAMAV_HOST` is set. In development a heuristic flags the EICAR test file and PDFs with active content. In production with no scanner configured, uploads fail closed.
4. Files are stored under random keys in a private directory outside `public/`, `0600` permissions. Each upload is a new version.
5. Downloads use 2-minute signed links bound to the user; RLS is checked again at read time and every read is audited. Responses are `attachment`, `nosniff`, and sandboxed by CSP.

## Lender integration

`LenderAdapter` (`src/server/lenders/types.ts`) covers submission, status retrieval, document transfer, webhook parsing and health. `callWithPolicy` adds timeouts, bounded exponential back-off (only for idempotent calls), a per-adapter rate limit and logging. Only partners that are *authorised* with a *live* integration — or the sandbox — can receive applications, and only with the customer's `share_with_lender` consent. The payload is minimised: no ID numbers, no inline documents.

The sandbox adapter is deterministic and labels everything it returns. Its webhook simulator in the admin portal goes through the same signature check, replay protection and status mapping as a real lender would.

## Notifications

Templates are versioned in code. Each send writes one log row per channel with a unique dedupe key, so retries and duplicate triggers are harmless. Security messages (OTP) always go; transactional messages respect channel preferences; reminders require explicit opt-in. Log previews never include codes, amounts or ID numbers. `NOTIFICATIONS_MODE=mock` records events without contacting anyone.

## Design system

Tokens are in `apps/web/src/app/globals.css`: ink `#0E2240`, blue `#2251C9`, teal `#0E8F7E` (success only), amber and red for attention and errors, borders `#D9DFEA` as the main structural device. Headings use Bricolage Grotesque; body uses Noto Sans with Devanagari and Telugu, all self-hosted. Tables are bordered; date filters have presets (Today, Last 7/30 days, This/Last month, All time); numeric inputs use Indian digit grouping with presets.
