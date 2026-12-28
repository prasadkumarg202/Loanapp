import "server-only";
import { many, one, pgCode, PgCodes, withTx } from "@/server/db";
import type { ApplicationStatus } from "@/lib/domain";
import { audit } from "../audit";
import { can, type Permission } from "../auth/permissions";
import { AppError, reevaluateDocuments, transition, type Actor } from "../applications/service";
import { loadApplication } from "../applications/repo";
import { notify } from "../notifications/service";
import { revokeAllSessions } from "../auth/otp";
import { queueIndex } from "../seo/indexing";

export function assertCan(actor: Actor, p: Permission) {
  if (!can(actor.roles, p)) throw new AppError("You don't have permission to do that", "forbidden");
}

/* ------------------------------------------------------------------ dashboard */

/**
 * Website sign-in counts for the dashboard. Aggregates only (no names or
 * numbers), computed as a trusted system query after the permission check,
 * because customers' sessions are otherwise private to each customer.
 */
export async function userActivity(actor: Actor) {
  assertCan(actor, "users.stats");
  return withTx({ system: true }, async (tx) => {
    const t = await one<{ total: number; mobile: number; google: number; online: number; today: number; week: number; new7: number; new30: number }>(tx,
      `select
         (select count(*)::int from profiles where deleted_at is null) as total,
         (select count(*)::int from profiles where deleted_at is null and phone is not null) as mobile,
         (select count(*)::int from profiles where deleted_at is null and google_sub is not null) as google,
         (select count(distinct user_id)::int from auth_sessions where revoked_at is null and expires_at > now() and last_seen_at > now() - interval '15 minutes') as online,
         (select count(distinct user_id)::int from auth_sessions where last_seen_at > now() - interval '24 hours') as today,
         (select count(distinct user_id)::int from auth_sessions where last_seen_at > now() - interval '7 days') as week,
         (select count(*)::int from profiles where deleted_at is null and created_at > now() - interval '7 days') as new7,
         (select count(*)::int from profiles where deleted_at is null and created_at > now() - interval '30 days') as new30`);
    const byMethod = await many<{ method: "otp" | "google"; n: number }>(tx,
      "select method, count(*)::int as n from auth_sessions where created_at > now() - interval '30 days' group by method");
    const daily = await many<{ day: string; n: number }>(tx,
      `select to_char(d, 'DD Mon') as day, coalesce(c.n, 0)::int as n
       from generate_series((now() at time zone 'Asia/Kolkata')::date - 13, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d
       left join (select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) as n from auth_sessions
                  where created_at > now() - interval '15 days' group by 1) c on c.day = d::date
       order by d`);
    return {
      ...t!,
      signInsMobile: byMethod.find((b) => b.method === "otp")?.n ?? 0,
      signInsGoogle: byMethod.find((b) => b.method === "google")?.n ?? 0,
      daily,
    };
  });
}

export async function dashboardMetrics(actor: Actor) {
  assertCan(actor, "admin.dashboard");
  return withTx({ userId: actor.id }, async (tx) => {
    const byStage = await many<{ status: ApplicationStatus; n: number }>(tx, "select status, count(*)::int as n from applications group by status");
    const newApps = await one<{ d7: number; d30: number }>(tx,
      `select count(*) filter (where submitted_at > now() - interval '7 days')::int as d7,
              count(*) filter (where submitted_at > now() - interval '30 days')::int as d30 from applications`);
    const pendingDocs = await one<{ n: number }>(tx, "select count(*)::int as n from application_tasks where status = 'open' and responsible = 'customer'");
    const processing = await one<{ median_hours: number | null }>(tx,
      `select round((percentile_cont(0.5) within group (order by extract(epoch from h.created_at - a.submitted_at) / 3600))::numeric, 1)::float as median_hours
       from applications a join application_status_history h on h.application_id = a.id and h.to_status = 'submitted_to_lender'
       where a.submitted_at is not null`);
    const funnel = await one<{ drafts: number; submitted: number; docs_complete: number; sent: number; approved: number }>(tx,
      `select count(*)::int as drafts,
         count(*) filter (where submitted_at is not null)::int as submitted,
         count(*) filter (where exists (select 1 from application_status_history h where h.application_id = a.id and h.to_status = 'documents_received'))::int as docs_complete,
         count(*) filter (where exists (select 1 from application_status_history h where h.application_id = a.id and h.to_status = 'submitted_to_lender'))::int as sent,
         count(*) filter (where exists (select 1 from application_status_history h where h.application_id = a.id and h.to_status = 'approved'))::int as approved
       from applications a`);
    const byPartner = await many<{ partner: string; submissions: number; accepted: number }>(tx,
      `select p.name as partner, count(s.id)::int as submissions, count(s.id) filter (where s.status = 'accepted')::int as accepted
       from lender_partners p left join lender_submissions s on s.partner_id = p.id group by p.name order by submissions desc`);
    const referrals = can(actor.roles, "reports.export") || actor.roles.includes("partner_manager")
      ? await many<{ code: string; visits: number; applications: number }>(tx,
          `select referral_code as code, count(*)::int as visits, count(application_id)::int as applications
           from partner_referrals where created_at > now() - interval '90 days' group by referral_code order by visits desc limit 10`)
      : [];
    const failedNotifications = await one<{ n: number }>(tx, "select count(*)::int as n from notification_logs where status = 'failed'");
    const integrationErrors = await one<{ n: number }>(tx,
      "select (select count(*) from lender_submissions where status = 'failed')::int + (select count(*) from integration_webhook_events where status in ('failed','rejected') and received_at > now() - interval '7 days')::int as n");
    const supportBacklog = await one<{ open: number; waiting: number }>(tx,
      "select count(*) filter (where status in ('open','in_progress'))::int as open, count(*) filter (where status = 'waiting_on_customer')::int as waiting from support_tickets");
    const daily = await many<{ day: string; n: number }>(tx,
      `select to_char(d, 'DD Mon') as day, (select count(*)::int from applications where submitted_at::date = d::date) as n
       from generate_series(current_date - 13, current_date, interval '1 day') d order by d`);
    return {
      byStage,
      newApps: newApps ?? { d7: 0, d30: 0 },
      pendingDocs: pendingDocs?.n ?? 0,
      medianHoursToLender: processing?.median_hours ?? null,
      funnel: funnel ?? { drafts: 0, submitted: 0, docs_complete: 0, sent: 0, approved: 0 },
      byPartner,
      referrals,
      failedNotifications: failedNotifications?.n ?? 0,
      integrationErrors: integrationErrors?.n ?? 0,
      supportBacklog: supportBacklog ?? { open: 0, waiting: 0 },
      daily,
    };
  });
}

/* ------------------------------------------------------------------ application queue */

export interface QueueFilters {
  q?: string;
  status?: string;
  from?: string;
  to?: string;
  partnerId?: string;
  mine?: boolean;
  purpose?: string;
  lowScore?: boolean;
}

export async function searchApplications(actor: Actor, f: QueueFilters, limit = 50) {
  assertCan(actor, "applications.view");
  const params: unknown[] = [];
  const where: string[] = [];
  const p = (v: unknown) => (params.push(v), `$${params.length}`);
  if (f.q?.trim()) {
    const q = f.q.trim();
    where.push(`(a.reference_no ilike ${p(`%${q}%`)} or ap.full_name ilike ${p(`%${q}%`)} or right(ap.phone, 4) = ${p(q.slice(-4))})`);
  }
  if (f.status) where.push(`a.status = ${p(f.status)}`);
  if (f.from) where.push(`a.created_at >= ${p(f.from)}::date`);
  if (f.to) where.push(`a.created_at < (${p(f.to)}::date + 1)`);
  if (f.partnerId) where.push(`a.preferred_partner_id = ${p(f.partnerId)}`);
  if (f.mine) where.push(`asg.assignee_user_id = ${p(actor.id)}`);
  if (f.purpose) where.push(`a.loan_purpose = ${p(f.purpose)}`);
  if (f.lowScore) where.push(`(a.credit_score_band in ('below_650','650_699','no_history') or exists (select 1 from unnest(a.credit_concerns) c where c <> 'report_error'))`);
  return withTx({ userId: actor.id }, (tx) =>
    many<{ id: string; reference_no: string; status: ApplicationStatus; loan_purpose: string; requested_amount: number | null; full_name: string | null; created_at: Date; submitted_at: Date | null; assignee: string | null; partner: string | null; open_tasks: number }>(
      tx,
      `select a.id, a.reference_no, a.status, a.loan_purpose, a.requested_amount, ap.full_name, a.created_at, a.submitted_at,
              pr.full_name as assignee, lp.name as partner,
              (select count(*)::int from application_tasks t where t.application_id = a.id and t.status = 'open') as open_tasks
       from applications a
       left join applicants ap on ap.application_id = a.id
       left join application_assignments asg on asg.application_id = a.id and asg.active
       left join profiles pr on pr.id = asg.assignee_user_id
       left join lender_partners lp on lp.id = a.preferred_partner_id
       ${where.length ? `where ${where.join(" and ")}` : ""}
       order by coalesce(a.submitted_at, a.created_at) desc limit ${Number(limit)}`,
      params,
    ),
  );
}

export async function getStaffApplication(actor: Actor, id: string) {
  assertCan(actor, "applications.view");
  return withTx({ userId: actor.id }, async (tx) => {
    const full = await loadApplication(tx, id);
    if (!full) return null;
    const [notes, assignment, submissions, lenderEvents, consents, auditTrail] = await Promise.all([
      many<{ id: string; body: string; author: string | null; created_at: Date }>(tx,
        "select n.id, n.body, p.full_name as author, n.created_at from application_notes n left join profiles p on p.id = n.author_user_id where n.application_id = $1 order by n.created_at desc", [id]),
      one<{ assignee_user_id: string; name: string | null }>(tx,
        "select x.assignee_user_id, p.full_name as name from application_assignments x join profiles p on p.id = x.assignee_user_id where x.application_id = $1 and x.active", [id]),
      many<{ id: string; partner: string; status: string; external_reference: string | null; attempts: number; last_error: string | null; created_at: Date }>(tx,
        "select s.id, p.name as partner, s.status, s.external_reference, s.attempts, s.last_error, s.created_at from lender_submissions s join lender_partners p on p.id = s.partner_id where s.application_id = $1", [id]),
      many<{ lender_status: string; mapped_status: string | null; message: string | null; occurred_at: Date }>(tx,
        "select lender_status, mapped_status, message, occurred_at from lender_status_events where application_id = $1 order by occurred_at", [id]),
      many<{ consent_type: string; consent_version: string; granted_at: Date; withdrawn_at: Date | null }>(tx,
        "select consent_type, consent_version, granted_at, withdrawn_at from user_consents where application_id = $1 order by granted_at", [id]),
      can(actor.roles, "audit.view")
        ? many<{ action: string; actor: string | null; created_at: Date; metadata: Record<string, unknown> }>(tx,
            "select l.action, p.full_name as actor, l.created_at, l.metadata from audit_logs l left join profiles p on p.id = l.actor_user_id where l.application_id = $1 order by l.created_at desc limit 100", [id])
        : Promise.resolve([]),
    ]);
    return { ...full, notes, assignment, submissions, lenderEvents, consents, auditTrail };
  });
}

export async function staffList(actor: Actor) {
  return withTx({ userId: actor.id }, (tx) =>
    many<{ id: string; full_name: string | null; phone: string; roles: string[] }>(tx,
      `select p.id, p.full_name, p.phone, array_agg(r.role order by r.role) as roles
       from profiles p join user_roles r on r.user_id = p.id group by p.id order by p.full_name`),
  );
}

export async function assignApplication(actor: Actor, appId: string, assigneeId: string | null) {
  assertCan(actor, "applications.assign");
  await withTx({ userId: actor.id }, async (tx) => {
    await tx.query("update application_assignments set active = false, ended_at = now() where application_id = $1 and active", [appId]);
    if (assigneeId) {
      const ok = await one<{ id: string }>(tx, "select user_id as id from user_roles where user_id = $1 and role in ('loan_officer','operations_manager','super_admin') limit 1", [assigneeId]);
      if (!ok) throw new AppError("That person can't own applications", "validation");
      await tx.query("insert into application_assignments (application_id, assignee_user_id, assigned_by) values ($1,$2,$3)", [appId, assigneeId, actor.id]);
    }
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "application.assign", entityType: "application", entityId: appId, applicationId: appId, metadata: { assigneeId } });
  });
}

export async function addNote(actor: Actor, appId: string, body: string) {
  assertCan(actor, "applications.notes");
  const text = body.trim();
  if (!text) throw new AppError("Note is empty", "validation");
  await withTx({ userId: actor.id }, async (tx) => {
    await tx.query("insert into application_notes (application_id, author_user_id, body) values ($1,$2,$3)", [appId, actor.id, text.slice(0, 4000)]);
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "application.note", entityType: "application", entityId: appId, applicationId: appId });
  });
}

export async function staffTransition(actor: Actor, appId: string, to: ApplicationStatus, note: string) {
  assertCan(actor, "applications.edit");
  await withTx({ userId: actor.id, statusSource: "staff" }, async (tx) => {
    await transition(tx, appId, to, "staff", actor.id, note || undefined);
    if (to === "withdrawn") {
      await tx.query("update application_tasks set status = 'done', completed_at = now() where application_id = $1 and status = 'open'", [appId]);
    }
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "application.status", entityType: "application", entityId: appId, applicationId: appId, metadata: { to } });
  });
  const app = await withTx({ system: true }, (tx) => one<{ user_id: string; reference_no: string }>(tx, "select user_id, reference_no from applications where id = $1", [appId]));
  if (app) await notify("status_update", { ref: app.reference_no }, { userId: app.user_id, applicationId: appId, dedupeKey: `staff:${appId}:${to}:${Date.now()}` });
}

export async function requestInformation(actor: Actor, appId: string, title: string, detail: string, docType: string | null) {
  assertCan(actor, "applications.edit");
  const app = await withTx({ userId: actor.id, statusSource: "staff" }, async (tx) => {
    const a = await one<{ status: ApplicationStatus; user_id: string; reference_no: string }>(tx, "select status, user_id, reference_no from applications where id = $1", [appId]);
    if (!a) throw new AppError("Application not found", "not_found");
    await tx.query(
      "insert into application_tasks (application_id, title, detail, responsible, doc_type, created_by) values ($1,$2,$3,'customer',$4,$5)",
      [appId, title.slice(0, 200), detail.slice(0, 1000) || null, docType, actor.id],
    );
    if (["submitted", "documents_pending", "documents_received", "verification_in_progress"].includes(a.status)) {
      await transition(tx, appId, "additional_info_requested", "staff", actor.id, title);
    }
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "application.request_info", entityType: "application", entityId: appId, applicationId: appId, metadata: { docType } });
    return a;
  });
  await notify("documents_requested", { ref: app.reference_no }, { userId: app.user_id, applicationId: appId, dedupeKey: `info:${appId}:${Date.now()}` });
}

export async function reviewDocument(actor: Actor, documentId: string, decision: "accepted" | "rejected", note: string) {
  assertCan(actor, "documents.review");
  if (decision === "rejected" && !note.trim()) throw new AppError("Tell the customer why the document wasn't accepted", "validation");
  const appId = await withTx({ userId: actor.id }, async (tx) => {
    const d = await one<{ application_id: string; doc_type: string }>(
      tx,
      `update application_documents set review_status = $2, review_note = nullif($3,''), reviewed_by = $4, reviewed_at = now()
       where id = $1 and deleted_at is null returning application_id, doc_type`,
      [documentId, decision, note.trim().slice(0, 500), actor.id],
    );
    if (!d) throw new AppError("Document not found", "not_found");
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: `document.${decision}`, entityType: "document", entityId: documentId, applicationId: d.application_id, metadata: { docType: d.doc_type } });
    return d.application_id;
  });
  if (decision === "rejected") {
    // Platform logic reopens the requirement: a customer task, and the stage back to pending if needed.
    await reevaluateDocuments(appId, actor.id);
    const app = await withTx({ system: true }, (tx) => one<{ user_id: string; reference_no: string }>(tx, "select user_id, reference_no from applications where id = $1", [appId]));
    if (app) await notify("documents_requested", { ref: app.reference_no }, { userId: app.user_id, applicationId: appId, dedupeKey: `reject:${documentId}` });
  }
}

/* ------------------------------------------------------------------ lender catalogue */

export async function listCatalogue(actor: Actor) {
  assertCan(actor, "lenders.view");
  return withTx({ userId: actor.id }, async (tx) => ({
    partners: await many<{ id: string; name: string; lender_type: string; authorization_status: string; integration_status: string; adapter_key: string | null; display_allowed: boolean; website: string | null }>(
      tx, "select id, name, lender_type, authorization_status, integration_status, adapter_key, display_allowed, website from lender_partners order by name"),
    products: await many<{ id: string; partner_id: string; partner: string; name: string; data_status: string; is_published: boolean; considers_low_credit_score: boolean; rate_min: number | null; rate_max: number | null; source_url: string | null; verified_on: string | null; effective_from: string | null; purposes: string[] }>(
      tx,
      `select p.id, p.partner_id, lp.name as partner, p.name, p.data_status, p.is_published, p.purposes, p.considers_low_credit_score,
              r.rate_min_percent as rate_min, r.rate_max_percent as rate_max, r.source_url, r.verified_on, r.effective_from
       from lender_products p join lender_partners lp on lp.id = p.partner_id
       left join lateral (select * from rate_history rh where rh.product_id = p.id order by effective_from desc, created_at desc limit 1) r on true
       order by lp.name, p.name`),
  }));
}

export async function addRateRecord(actor: Actor, productId: string, r: { rateMin: number; rateMax: number; effectiveFrom: string; sourceUrl: string; verifiedOn: string; note: string; dataStatus: "illustrative" | "unverified" | "verified" }) {
  assertCan(actor, "lenders.manage");
  if (r.dataStatus === "verified" && (!r.sourceUrl || !r.verifiedOn)) {
    throw new AppError("A verified rate needs a source URL and the date you checked it", "validation");
  }
  if (r.sourceUrl && !/^https:\/\//.test(r.sourceUrl)) throw new AppError("Source must be an https:// link", "validation");
  await withTx({ userId: actor.id }, async (tx) => {
    await tx.query(
      `insert into rate_history (product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note)
       values ($1,$2,$3,$4,nullif($5,''),nullif($6,'')::date,$7,nullif($8,''))`,
      [productId, r.rateMin, r.rateMax, r.effectiveFrom, r.sourceUrl, r.verifiedOn, actor.id, r.note],
    );
    await tx.query("update lender_products set data_status = $2 where id = $1", [productId, r.dataStatus]);
    await queueIndex(tx, ["/compare-home-loans", "/interest-rates-and-charges"], "updated");
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "lender.rate_update", entityType: "lender_product", entityId: productId, metadata: { rateMin: r.rateMin, rateMax: r.rateMax, dataStatus: r.dataStatus, sourceUrl: r.sourceUrl || null } });
  });
}

export async function setProductPublished(actor: Actor, productId: string, published: boolean) {
  assertCan(actor, "lenders.manage");
  await withTx({ userId: actor.id }, async (tx) => {
    await tx.query("update lender_products set is_published = $2 where id = $1", [productId, published]);
    // Comparison and rates pages change; tell search engines.
    await queueIndex(tx, ["/compare-home-loans", "/interest-rates-and-charges", "/loans"], "updated");
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: published ? "lender.product_publish" : "lender.product_unpublish", entityType: "lender_product", entityId: productId });
  });
}

/** Only set when the lender has said in writing that it considers low or thin credit histories. */
export async function setProductLowScore(actor: Actor, productId: string, value: boolean) {
  assertCan(actor, "lenders.manage");
  await withTx({ userId: actor.id }, async (tx) => {
    await tx.query("update lender_products set considers_low_credit_score = $2 where id = $1", [productId, value]);
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "lender.product_low_score", entityType: "lender_product", entityId: productId, metadata: { value } });
  });
}

export async function updatePartnerStatus(actor: Actor, partnerId: string, authorization: string, displayAllowed: boolean) {
  assertCan(actor, "lenders.manage");
  await withTx({ userId: actor.id }, async (tx) => {
    await tx.query("update lender_partners set authorization_status = $2, display_allowed = $3 where id = $1 and lender_type <> 'sandbox'", [partnerId, authorization, displayAllowed]);
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "lender.partner_update", entityType: "lender_partner", entityId: partnerId, metadata: { authorization, displayAllowed } });
  });
}

/* ------------------------------------------------------------------ support */

export async function listTickets(actor: Actor, status?: string) {
  assertCan(actor, "tickets.view");
  return withTx({ userId: actor.id }, (tx) =>
    many<{ id: string; ticket_no: string; subject: string; category: string; status: string; priority: string; customer: string | null; created_at: Date; updated_at: Date; reference_no: string | null }>(tx,
      `select t.id, t.ticket_no, t.subject, t.category, t.status, t.priority, p.full_name as customer, t.created_at, t.updated_at, a.reference_no
       from support_tickets t join profiles p on p.id = t.user_id left join applications a on a.id = t.application_id
       ${status ? "where t.status = $1" : ""} order by t.status in ('resolved','closed'), t.updated_at desc limit 100`,
      status ? [status] : []),
  );
}

export async function staffReplyTicket(actor: Actor, ticketId: string, body: string, internal: boolean, status: string) {
  assertCan(actor, "tickets.manage");
  const t = await withTx({ userId: actor.id }, async (tx) => {
    if (body.trim()) {
      await tx.query("insert into support_ticket_messages (ticket_id, author_user_id, author_kind, body, internal) values ($1,$2,'staff',$3,$4)", [ticketId, actor.id, body.trim().slice(0, 5000), internal]);
    }
    const row = await one<{ user_id: string; ticket_no: string }>(tx, "update support_tickets set status = $2, assigned_to = coalesce(assigned_to, $3) where id = $1 returning user_id, ticket_no", [ticketId, status, actor.id]);
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "ticket.reply", entityType: "support_ticket", entityId: ticketId, metadata: { internal, status } });
    return row;
  });
  if (t && body.trim() && !internal) await notify("ticket_update", { ticket: t.ticket_no }, { userId: t.user_id, dedupeKey: `ticket:${ticketId}:${Date.now()}` });
}

/* ------------------------------------------------------------------ audit, exports, users */

export async function auditLog(actor: Actor, filters: { action?: string; from?: string; to?: string }) {
  assertCan(actor, "audit.view");
  const params: unknown[] = [];
  const where: string[] = [];
  if (filters.action) {
    params.push(`${filters.action}%`);
    where.push(`l.action like $${params.length}`);
  }
  if (filters.from) {
    params.push(filters.from);
    where.push(`l.created_at >= $${params.length}::date`);
  }
  if (filters.to) {
    params.push(filters.to);
    where.push(`l.created_at < $${params.length}::date + 1`);
  }
  return withTx({ userId: actor.id }, (tx) =>
    many<{ id: number; action: string; entity_type: string; entity_id: string | null; actor: string | null; actor_roles: string[]; created_at: Date; metadata: Record<string, unknown>; reference_no: string | null }>(tx,
      `select l.id, l.action, l.entity_type, l.entity_id, p.full_name as actor, l.actor_roles, l.created_at, l.metadata, a.reference_no
       from audit_logs l left join profiles p on p.id = l.actor_user_id left join applications a on a.id = l.application_id
       ${where.length ? `where ${where.join(" and ")}` : ""} order by l.id desc limit 200`, params),
  );
}

/** Minimised export: no names, phones, emails, DOBs or income figures. */
export async function exportApplicationsCsv(actor: Actor, f: QueueFilters): Promise<string> {
  assertCan(actor, "reports.export");
  const rows = await searchApplications(actor, f, 5000);
  const band = (n: number | null) => (n === null ? "" : n < 2_500_000 ? "< 25L" : n < 5_000_000 ? "25L–50L" : n < 10_000_000 ? "50L–1Cr" : "≥ 1Cr");
  const lines = ["reference,purpose,status,amount_band,partner,created_on,submitted_on,open_tasks"];
  for (const r of rows) {
    lines.push([r.reference_no, r.loan_purpose, r.status, band(r.requested_amount), r.partner ?? "", r.created_at.toISOString().slice(0, 10), r.submitted_at?.toISOString().slice(0, 10) ?? "", r.open_tasks]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
  }
  await withTx({ userId: actor.id }, (tx) => audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "report.export", entityType: "applications", metadata: { rows: rows.length, filters: f } }));
  return lines.join("\n");
}

export async function grantRole(actor: Actor, phone: string, role: string) {
  assertCan(actor, "users.manage");
  await withTx({ userId: actor.id }, async (tx) => {
    const p = await one<{ id: string }>(tx, "select id from profiles where phone = $1 and deleted_at is null", [phone]);
    if (!p) throw new AppError("No user with that mobile number has signed in yet", "not_found");
    try {
      await tx.query("insert into user_roles (user_id, role, granted_by) values ($1,$2,$3)", [p.id, role, actor.id]);
    } catch (e) {
      if (pgCode(e) === PgCodes.uniqueViolation) return;
      throw e;
    }
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "user.role_grant", entityType: "profile", entityId: p.id, metadata: { role } });
  });
}

export async function revokeRole(actor: Actor, userId: string, role: string) {
  assertCan(actor, "users.manage");
  if (userId === actor.id && role === "super_admin") throw new AppError("You can't remove your own super admin role", "validation");
  await withTx({ userId: actor.id }, async (tx) => {
    await tx.query("delete from user_roles where user_id = $1 and role = $2", [userId, role]);
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "user.role_revoke", entityType: "profile", entityId: userId, metadata: { role } });
  });
}

export async function listDataRequests(actor: Actor) {
  assertCan(actor, "audit.view");
  return withTx({ userId: actor.id }, (tx) =>
    many<{ id: string; kind: string; status: string; created_at: Date; phone: string; user_id: string }>(tx,
      "select d.id, d.kind, d.status, d.created_at, p.phone, d.user_id from data_requests d join profiles p on p.id = d.user_id order by d.status = 'open' desc, d.created_at desc limit 100"),
  );
}

/**
 * Account deletion: personal profile fields cleared, sessions revoked, drafts
 * discarded. Submitted applications are kept until their retention date
 * because lending records may be legally required — confirm with counsel.
 */
export async function completeAccountDeletion(actor: Actor, requestId: string) {
  assertCan(actor, "users.manage");
  const userId = await withTx({ system: true }, async (tx) => {
    const r = await one<{ user_id: string }>(tx, "select user_id from data_requests where id = $1 and kind = 'account_deletion' and status in ('open','in_progress')", [requestId]);
    if (!r) throw new AppError("Request not found or already handled", "not_found");
    await tx.query("delete from applications where user_id = $1 and status = 'draft'", [r.user_id]);
    await tx.query("update profiles set full_name = null, email = null, deleted_at = now() where id = $1", [r.user_id]);
    await tx.query("update notification_preferences set sms = false, email = false, whatsapp = false, draft_reminders = false where user_id = $1", [r.user_id]);
    await tx.query("update data_requests set status = 'completed', resolved_by = $2, resolved_at = now() where id = $1", [requestId, actor.id]);
    await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "privacy.account_deleted", entityType: "profile", entityId: r.user_id });
    return r.user_id;
  });
  await revokeAllSessions(userId);
}
