import "server-only";
import { many, one, withTx } from "@/server/db";
import { audit } from "../audit";
import { AppError, type Actor } from "../applications/service";

export async function getPreferences(user: Actor) {
  return withTx({ userId: user.id }, (tx) =>
    one<{ sms: boolean; email: boolean; whatsapp: boolean; draft_reminders: boolean }>(
      tx, "select sms, email, whatsapp, draft_reminders from notification_preferences where user_id = $1", [user.id]),
  );
}

export async function savePreferences(user: Actor, p: { sms: boolean; email: boolean; whatsapp: boolean; draftReminders: boolean }) {
  await withTx({ userId: user.id }, async (tx) => {
    await tx.query(
      `insert into notification_preferences (user_id, sms, email, whatsapp, draft_reminders, updated_at) values ($1,$2,$3,$4,$5,now())
       on conflict (user_id) do update set sms = $2, email = $3, whatsapp = $4, draft_reminders = $5, updated_at = now()`,
      [user.id, p.sms, p.email, p.whatsapp, p.draftReminders],
    );
    await audit(tx, { actorUserId: user.id, action: "preferences.update", entityType: "profile", entityId: user.id, metadata: p });
  });
}

export async function saveProfile(user: Actor, p: { fullName: string; email: string; language: "en" | "hi" | "te" }) {
  await withTx({ userId: user.id }, async (tx) => {
    await tx.query("update profiles set full_name = nullif($2,''), email = nullif($3,'')::text, preferred_language = $4 where id = $1", [user.id, p.fullName, p.email, p.language]);
    await audit(tx, { actorUserId: user.id, action: "profile.update", entityType: "profile", entityId: user.id });
  });
}

export async function listConsents(user: Actor) {
  return withTx({ userId: user.id }, (tx) =>
    many<{ id: string; consent_type: string; consent_version: string; granted_at: Date; withdrawn_at: Date | null; reference_no: string | null; app_status: string | null }>(
      tx,
      `select c.id, c.consent_type, c.consent_version, c.granted_at, c.withdrawn_at, a.reference_no, a.status as app_status
       from user_consents c left join applications a on a.id = c.application_id where c.user_id = $1 order by c.granted_at desc`,
      [user.id],
    ),
  );
}

/**
 * Withdrawing a processing/sharing consent stops future processing. It does not
 * undo what a lender already received — we say so in the UI and open a task.
 */
export async function withdrawConsent(user: Actor, consentId: string) {
  const res = await withTx({ userId: user.id }, async (tx) => {
    const c = await one<{ application_id: string | null; consent_type: string }>(
      tx, "update user_consents set withdrawn_at = now() where id = $1 and user_id = $2 and withdrawn_at is null returning application_id, consent_type", [consentId, user.id]);
    if (!c) throw new AppError("Consent not found or already withdrawn", "not_found");
    await audit(tx, { actorUserId: user.id, action: "consent.withdraw", entityType: "consent", entityId: consentId, applicationId: c.application_id, metadata: { type: c.consent_type } });
    return c;
  });
  if (res.application_id) {
    await withTx({ system: true }, (tx) =>
      tx.query(
        "insert into application_tasks (application_id, title, detail, responsible) values ($1, $2, 'Stop processing that depends on this consent and tell the customer what happens next.', 'platform')",
        [res.application_id, `Customer withdrew consent: ${res.consent_type.replace(/_/g, " ")}`],
      ),
    );
  }
}

export async function createTicket(user: Actor, t: { category: string; subject: string; body: string; applicationId?: string }) {
  return withTx({ userId: user.id }, async (tx) => {
    if (t.applicationId) {
      const ok = await one(tx, "select 1 from applications where id = $1 and user_id = $2", [t.applicationId, user.id]);
      if (!ok) throw new AppError("Application not found", "not_found");
    }
    const row = await one<{ id: string; ticket_no: string }>(
      tx,
      `insert into support_tickets (user_id, application_id, category, subject, priority)
       values ($1, $2, $3, $4, $5) returning id, ticket_no`,
      [user.id, t.applicationId || null, t.category, t.subject, t.category === "complaint" ? "high" : "normal"],
    );
    await tx.query("insert into support_ticket_messages (ticket_id, author_user_id, author_kind, body) values ($1,$2,'customer',$3)", [row!.id, user.id, t.body]);
    await audit(tx, { actorUserId: user.id, action: "ticket.create", entityType: "support_ticket", entityId: row!.id, applicationId: t.applicationId || null, metadata: { category: t.category } });
    return row!;
  });
}

export async function listTickets(user: Actor) {
  return withTx({ userId: user.id }, (tx) =>
    many<{ id: string; ticket_no: string; subject: string; status: string; category: string; updated_at: Date }>(
      tx, "select id, ticket_no, subject, status, category, updated_at from support_tickets where user_id = $1 order by updated_at desc", [user.id]),
  );
}

export async function getTicket(user: Actor, id: string) {
  return withTx({ userId: user.id }, async (tx) => {
    const t = await one<{ id: string; ticket_no: string; subject: string; status: string; category: string; created_at: Date; user_id: string; reference_no: string | null }>(
      tx,
      "select t.id, t.ticket_no, t.subject, t.status, t.category, t.created_at, t.user_id, a.reference_no from support_tickets t left join applications a on a.id = t.application_id where t.id = $1",
      [id],
    );
    if (!t) return null;
    const messages = await many<{ id: string; author_kind: string; body: string; internal: boolean; created_at: Date; author: string | null }>(
      tx,
      "select m.id, m.author_kind, m.body, m.internal, m.created_at, p.full_name as author from support_ticket_messages m left join profiles p on p.id = m.author_user_id where m.ticket_id = $1 order by m.created_at",
      [id],
    );
    return { ...t, messages };
  });
}

export async function replyTicket(user: Actor, id: string, body: string) {
  await withTx({ userId: user.id }, async (tx) => {
    const t = await one<{ status: string }>(tx, "select status from support_tickets where id = $1 and user_id = $2", [id, user.id]);
    if (!t) throw new AppError("Ticket not found", "not_found");
    await tx.query("insert into support_ticket_messages (ticket_id, author_user_id, author_kind, body) values ($1,$2,'customer',$3)", [id, user.id, body]);
    await tx.query("update support_tickets set status = case when status in ('resolved','closed','waiting_on_customer') then 'open' else status end where id = $1", [id]);
  });
}

export async function requestAccountDeletion(user: Actor) {
  await withTx({ userId: user.id }, async (tx) => {
    const open = await one(tx, "select 1 from data_requests where user_id = $1 and kind = 'account_deletion' and status in ('open','in_progress')", [user.id]);
    if (open) return;
    await tx.query("insert into data_requests (user_id, kind) values ($1, 'account_deletion')", [user.id]);
    await audit(tx, { actorUserId: user.id, action: "privacy.deletion_requested", entityType: "profile", entityId: user.id });
  });
}

export async function listDataRequests(user: Actor) {
  return withTx({ userId: user.id }, (tx) =>
    many<{ id: string; kind: string; status: string; created_at: Date }>(tx, "select id, kind, status, created_at from data_requests where user_id = $1 order by created_at desc", [user.id]),
  );
}

type PublishedProduct = {
  id: string; partner: string; lender_type: string; name: string; purposes: string[]; applicant_types: string[];
  min_amount: number; max_amount: number; min_tenure_months: number; max_tenure_months: number; rate_type: "floating" | "fixed" | "hybrid";
  processing_fee_percent: number; processing_fee_min: number; processing_fee_max: number | null; other_flat_fees: number;
  prepayment_note: string; data_status: "illustrative" | "unverified" | "verified"; rate_min: number; rate_max: number;
  verified_on: string | null; source_url: string | null; required_documents: string[]; authorization_status: string;
  considers_low_credit_score: boolean;
};

/**
 * Published catalogue. Preview deployments without a database can set
 * CATALOGUE_FALLBACK=demo to show the built-in fictional demo catalogue (the
 * same rows the seed loads, all labelled "illustrative") instead of an error.
 * Never set it on a live site: a database outage there must stay visible.
 */
export async function publishedProducts(): Promise<PublishedProduct[]> {
  try {
    return await queryPublishedProducts();
  } catch (e) {
    if (process.env.CATALOGUE_FALLBACK === "demo") {
      const demo = (await import("@/content/demo-catalogue.json")).default as PublishedProduct[];
      return demo.filter((p) => p.data_status === "illustrative");
    }
    throw e;
  }
}

function queryPublishedProducts() {
  return withTx({}, (tx) =>
    many<{
      id: string; partner: string; lender_type: string; name: string; purposes: string[]; applicant_types: string[];
      min_amount: number; max_amount: number; min_tenure_months: number; max_tenure_months: number; rate_type: "floating" | "fixed" | "hybrid";
      processing_fee_percent: number; processing_fee_min: number; processing_fee_max: number | null; other_flat_fees: number;
      prepayment_note: string; data_status: "illustrative" | "unverified" | "verified"; rate_min: number; rate_max: number;
      verified_on: string | null; source_url: string | null; required_documents: string[]; authorization_status: string;
      considers_low_credit_score: boolean;
    }>(
      tx,
      `select p.id, lp.name as partner, lp.lender_type, p.name, p.purposes, p.applicant_types, p.min_amount, p.max_amount,
              p.min_tenure_months, p.max_tenure_months, p.rate_type, p.processing_fee_percent, p.processing_fee_min,
              p.processing_fee_max, p.other_flat_fees, p.prepayment_note, p.data_status, r.rate_min_percent as rate_min,
              r.rate_max_percent as rate_max, r.verified_on, r.source_url, p.required_documents, lp.authorization_status,
              p.considers_low_credit_score
       from lender_products p
       join lender_partners lp on lp.id = p.partner_id and lp.display_allowed
       join lateral (select * from rate_history rh where rh.product_id = p.id and rh.effective_from <= current_date
                     order by effective_from desc, created_at desc limit 1) r on true
       where p.is_published
       order by lp.name, p.name`,
    ),
  );
}

/** Anonymous attribution capture; returns the row id kept in a first-party cookie. */
export async function recordReferral(r: { code: string; source?: string; medium?: string; campaign?: string; path: string }): Promise<string> {
  const id = crypto.randomUUID();
  await withTx({}, (tx) =>
    tx.query(
      "insert into partner_referrals (id, referral_code, utm_source, utm_medium, utm_campaign, landing_path) values ($1,$2,$3,$4,$5,$6)",
      [id, r.code.slice(0, 40), r.source?.slice(0, 60) ?? null, r.medium?.slice(0, 60) ?? null, r.campaign?.slice(0, 60) ?? null, r.path.slice(0, 200)],
    ),
  );
  return id;
}

/** Attach a captured referral to the application it led to (first touch wins). */
export async function linkReferral(referralId: string, userId: string, applicationId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(referralId)) return;
  await withTx({ system: true }, (tx) =>
    tx.query("update partner_referrals set user_id = $2, application_id = $3 where id = $1 and application_id is null", [referralId, userId, applicationId]),
  );
}
