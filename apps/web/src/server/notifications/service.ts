import "server-only";
import { one, withTx, many } from "@loanapp/db";
import { ProviderNotConfigured, providerFor } from "./providers";
import { templates, type Channel, type TemplateKey, type TemplateVars } from "./templates";

export interface NotifyOptions {
  /** null only for login OTPs sent before a profile exists. */
  userId: string | null;
  applicationId?: string | null;
  /** Unique per logical event; a repeat with the same key is suppressed. */
  dedupeKey: string;
  /** Override destination (used for OTP before a profile exists). */
  phone?: string;
}

interface Recipient {
  phone: string | null;
  email: string | null;
  sms: boolean;
  emailOn: boolean;
  whatsapp: boolean;
  draft_reminders: boolean;
}

export const MAX_ATTEMPTS = 3;

/**
 * Consent- and preference-aware dispatch. Each channel gets its own log row
 * (dedupe key + channel), so retries and duplicates are tracked per channel.
 */
export async function notify<K extends TemplateKey>(key: K, vars: TemplateVars<K>, opts: NotifyOptions): Promise<void> {
  const tpl = templates[key];
  const rendered = (tpl.render as (v: TemplateVars<K>) => ReturnType<typeof tpl.render>)(vars);

  const recipient = !opts.userId
    ? null
    : await withTx({ system: true }, (tx) =>
    one<Recipient>(
      tx,
      `select p.phone, p.email::text as email,
              coalesce(np.sms, true) as sms, coalesce(np.email, true) as "emailOn",
              coalesce(np.whatsapp, false) as whatsapp, coalesce(np.draft_reminders, false) as draft_reminders
       from profiles p left join notification_preferences np on np.user_id = p.id
       where p.id = $1 and p.deleted_at is null`,
      [opts.userId],
    ),
  );

  for (const channel of tpl.channels as Channel[]) {
    const dedupeKey = `${opts.dedupeKey}:${channel}`;
    const to = channel === "email" ? recipient?.email : (opts.phone ?? recipient?.phone);
    let suppressed: string | null = null;
    if (!to) suppressed = "no_destination";
    else if (tpl.kind === "reminder" && !recipient?.draft_reminders) suppressed = "reminders_not_opted_in";
    else if (tpl.kind !== "security" && recipient) {
      if (channel === "sms" && !recipient.sms) suppressed = "channel_disabled";
      if (channel === "email" && !recipient.emailOn) suppressed = "channel_disabled";
      if (channel === "whatsapp" && !recipient.whatsapp) suppressed = "channel_disabled";
    }

    const provider = providerFor(channel);
    const logId = await withTx({ system: true }, async (tx) => {
      const row = await one<{ id: string }>(
        tx,
        `insert into notification_logs (user_id, application_id, channel, template_key, template_version, dedupe_key,
           status, suppressed_reason, provider, preview)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         on conflict (dedupe_key) do nothing returning id`,
        [opts.userId, opts.applicationId ?? null, channel, tpl.key, tpl.version, dedupeKey,
         suppressed ? "suppressed" : "queued", suppressed, provider.name, rendered.preview],
      );
      return row?.id ?? null;
    });
    if (!logId || suppressed || !to) continue; // duplicate or suppressed
    await deliver(logId, channel, to, rendered.sms, rendered.emailSubject, rendered.emailText);
  }
}

async function deliver(logId: string, channel: Channel, to: string, sms: string, subject: string, text: string) {
  const provider = providerFor(channel);
  try {
    const res = await provider.send(channel === "email" ? { to, subject, body: text } : { to, body: sms });
    await withTx({ system: true }, (tx) =>
      tx.query(
        `update notification_logs set status = $2, provider_message_id = $3, attempts = attempts + 1, last_error = null where id = $1`,
        [logId, provider.name === "mock" ? "mock_sent" : "sent", res.providerMessageId],
      ),
    );
  } catch (err) {
    const notConfigured = err instanceof ProviderNotConfigured;
    await withTx({ system: true }, (tx) =>
      tx.query(
        `update notification_logs set status = $2, suppressed_reason = $3, attempts = attempts + 1, last_error = $4 where id = $1`,
        [logId, notConfigured ? "suppressed" : "failed", notConfigured ? "channel_not_configured" : null,
         (err as Error).message.slice(0, 300)],
      ),
    );
  }
}

/**
 * Background retry for failed sends. Message bodies are not stored, so we
 * re-render from the template with the reference held in the preview-safe
 * context: only non-security templates whose vars can be reconstructed are retried.
 */
export async function retryFailedNotifications(): Promise<{ retried: number; gaveUp: number }> {
  const failed = await withTx({ system: true }, (tx) =>
    many<{ id: string; channel: Channel; template_key: string; attempts: number; application_id: string | null; user_id: string | null; created_at: Date }>(
      tx,
      `select id, channel, template_key, attempts, application_id, user_id, created_at from notification_logs
       where status = 'failed' and attempts < $1 and updated_at < now() - (attempts * interval '5 minutes')
       order by created_at limit 100`,
      [MAX_ATTEMPTS],
    ),
  );
  let retried = 0;
  let gaveUp = 0;
  for (const row of failed) {
    if (row.template_key === "otp" || !row.user_id || !row.application_id) {
      // OTPs are never re-sent (the code is not stored); the user requests a new one.
      await withTx({ system: true }, (tx) =>
        tx.query(`update notification_logs set attempts = $2, last_error = 'not retryable' where id = $1`, [row.id, MAX_ATTEMPTS]),
      );
      gaveUp++;
      continue;
    }
    const ctx = await withTx({ system: true }, (tx) =>
      one<{ ref: string; phone: string; email: string | null }>(
        tx,
        `select a.reference_no as ref, p.phone, p.email::text as email from applications a join profiles p on p.id = a.user_id where a.id = $1`,
        [row.application_id],
      ),
    );
    const tpl = templates[row.template_key as TemplateKey];
    if (!ctx || !tpl) continue;
    const r = (tpl.render as (v: Record<string, string>) => ReturnType<typeof tpl.render>)({ ref: ctx.ref, ticket: ctx.ref, partner: "The lender" });
    const to = row.channel === "email" ? ctx.email : ctx.phone;
    if (!to) continue;
    await deliver(row.id, row.channel, to, r.sms, r.emailSubject, r.emailText);
    retried++;
  }
  return { retried, gaveUp };
}
