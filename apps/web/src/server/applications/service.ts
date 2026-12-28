import "server-only";
import { many, one, pgCode, PgCodes, withTx, type StatusSource, type Tx } from "@/server/db";
import type { z } from "zod";
import { buildChecklist, type ChecklistItem } from "@/lib/documents";
import type { ApplicationStatus } from "@/lib/domain";
import {
  CONSENTS,
  type ConsentType,
  type basicDetailsSchema,
  type businessSchema,
  type loanUseSchema,
  type coApplicantsSchema,
  type incomeSchema,
  type liabilitiesSchema,
  type loanRequirementSchema,
  type propertySchema,
} from "@/lib/validation";
import type { LoanPurpose } from "@loanapp/finance";
import { audit } from "../audit";
import { sha256 } from "../crypto";
import { notify } from "../notifications/service";
import { loadApplication, type FullApplication } from "./repo";
import { canTransition } from "./state";

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: "not_found" | "forbidden" | "invalid_state" | "incomplete" | "duplicate" | "validation",
  ) {
    super(message);
  }
}

export interface Actor {
  id: string;
  roles: string[];
}

/** Records a status change with history. Caller must already hold a tx with the right status_source. */
export async function transition(
  tx: Tx,
  appId: string,
  to: ApplicationStatus,
  source: StatusSource,
  actorId: string | null,
  note?: string,
): Promise<void> {
  const cur = await one<{ status: ApplicationStatus }>(tx, "select status from applications where id = $1 for update", [appId]);
  if (!cur) throw new AppError("Application not found", "not_found");
  if (cur.status === to) return;
  if (!canTransition(source, cur.status, to)) {
    throw new AppError(`Can't move from ${cur.status} to ${to}`, "invalid_state");
  }
  await tx.query(
    `update applications set status = $2,
       withdrawn_at = case when $2 = 'withdrawn' then now() else withdrawn_at end
     where id = $1`,
    [appId, to],
  );
  await tx.query(
    `insert into application_status_history (application_id, from_status, to_status, source, actor_user_id, note)
     values ($1, $2, $3, $4, $5, $6)`,
    [appId, cur.status, to, source, actorId, note ?? null],
  );
}

/* ------------------------------------------------------------------ drafts */

export interface StartResult {
  applicationId: string;
  resumed: boolean;
  otherActive: { id: string; reference_no: string; status: string }[];
}

/** Resume an existing draft for this purpose or create one. Reports other active applications for duplicate detection. */
export async function startApplication(user: Actor, purpose: LoanPurpose, allowDuplicate: boolean): Promise<StartResult> {
  return withTx({ userId: user.id, statusSource: "customer" }, async (tx) => {
    const otherActive = await many<{ id: string; reference_no: string; status: string }>(
      tx,
      `select id, reference_no, status from applications
       where user_id = $1 and loan_purpose = $2 and status not in ('draft','declined','withdrawn','disbursed')`,
      [user.id, purpose],
    );
    const draft = await one<{ id: string }>(tx, "select id from applications where user_id = $1 and loan_purpose = $2 and status = 'draft'", [user.id, purpose]);
    if (draft) return { applicationId: draft.id, resumed: true, otherActive };
    if (otherActive.length && !allowDuplicate) {
      throw Object.assign(new AppError("You already have an active application for this purpose", "duplicate"), { otherActive });
    }
    const created = await one<{ id: string; reference_no: string }>(
      tx,
      "insert into applications (user_id, loan_purpose) values ($1, $2) returning id, reference_no",
      [user.id, purpose],
    );
    await tx.query(
      `insert into application_status_history (application_id, from_status, to_status, source, actor_user_id, note)
       values ($1, null, 'draft', 'customer', $2, 'Draft created')`,
      [created!.id, user.id],
    );
    await audit(tx, { actorUserId: user.id, action: "application.create", entityType: "application", entityId: created!.id, applicationId: created!.id, metadata: { purpose, duplicateAcknowledged: otherActive.length > 0 } });
    return { applicationId: created!.id, resumed: false, otherActive };
  });
}

export async function getOwnApplication(user: Actor, id: string): Promise<FullApplication> {
  const full = await withTx({ userId: user.id }, (tx) => loadApplication(tx, id));
  if (!full || full.app.user_id !== user.id) throw new AppError("Application not found", "not_found");
  return full;
}

export async function listOwnApplications(user: Actor) {
  return withTx({ userId: user.id }, (tx) =>
    many<{ id: string; reference_no: string; loan_purpose: string; status: ApplicationStatus; requested_amount: number | null; updated_at: Date; current_step: number; open_tasks: number; customer_tasks: number }>(
      tx,
      `select a.id, a.reference_no, a.loan_purpose, a.status, a.requested_amount, a.updated_at, a.current_step,
         (select count(*)::int from application_tasks t where t.application_id = a.id and t.status = 'open') as open_tasks,
         (select count(*)::int from application_tasks t where t.application_id = a.id and t.status = 'open' and t.responsible = 'customer') as customer_tasks
       from applications a where a.user_id = $1 order by a.updated_at desc`,
      [user.id],
    ),
  );
}

const EDITABLE: ApplicationStatus[] = ["draft"];

async function editableDraft(tx: Tx, user: Actor, id: string) {
  const a = await one<{ status: ApplicationStatus; current_step: number }>(
    tx,
    "select status, current_step from applications where id = $1 and user_id = $2 for update",
    [id, user.id],
  );
  if (!a) throw new AppError("Application not found", "not_found");
  if (!EDITABLE.includes(a.status)) throw new AppError("This application has been submitted and can no longer be edited here", "invalid_state");
  return a;
}

async function advance(tx: Tx, id: string, completedStep: number) {
  await tx.query("update applications set current_step = greatest(current_step, $2) where id = $1", [id, completedStep + 1]);
}

/* ------------------------------------------------------------------ wizard steps (autosaved on every Continue) */

export async function saveBasicDetails(user: Actor & { phone: string }, id: string, d: z.infer<typeof basicDetailsSchema>) {
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    await tx.query(
      `insert into applicants (application_id, full_name, date_of_birth, email, phone, residential_status, city, state, pincode)
       values ($1,$2,$3,nullif($4,''),$5,$6,$7,$8,nullif($9,''))
       on conflict (application_id) do update set full_name = excluded.full_name, date_of_birth = excluded.date_of_birth,
         email = excluded.email, residential_status = excluded.residential_status, city = excluded.city,
         state = excluded.state, pincode = excluded.pincode`,
      [id, d.fullName, d.dateOfBirth, d.email ?? "", user.phone, d.residentialStatus, d.city, d.state, d.pincode ?? ""],
    );
    await tx.query("update profiles set full_name = coalesce(full_name, $2), email = coalesce(email, nullif($3,'')::text) where id = $1", [user.id, d.fullName, d.email ?? ""]);
    await advance(tx, id, 2);
  });
}

export async function saveIncome(user: Actor, id: string, d: z.infer<typeof incomeSchema>) {
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    await tx.query("delete from income_records where application_id = $1 and co_applicant_id is null", [id]);
    await tx.query(
      `insert into income_records (application_id, employment_type, employer_or_business, monthly_net_income, other_monthly_income, years_in_current_work)
       values ($1,$2,$3,$4,$5,$6)`,
      [id, d.employmentType, d.employerOrBusiness, d.monthlyNetIncome, d.otherMonthlyIncome, d.yearsInCurrentWork],
    );
    await advance(tx, id, 3);
  });
}

export async function saveLiabilities(user: Actor, id: string, d: z.infer<typeof liabilitiesSchema>) {
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    await tx.query("delete from liability_records where application_id = $1", [id]);
    for (const l of d.items) {
      await tx.query(
        "insert into liability_records (application_id, liability_type, lender_name, monthly_emi, outstanding_amount) values ($1,$2,$3,$4,$5)",
        [id, l.liabilityType, l.lenderName || null, l.monthlyEmi, l.outstandingAmount],
      );
    }
    await advance(tx, id, 4);
  });
}

export async function saveLoanRequirement(user: Actor, id: string, d: z.infer<typeof loanRequirementSchema>) {
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    let partnerId: string | null = null;
    if (d.preferredProductId) {
      const p = await one<{ partner_id: string }>(tx, "select partner_id from lender_products where id = $1 and is_published", [d.preferredProductId]);
      if (!p) throw new AppError("That product is no longer available", "validation");
      partnerId = p.partner_id;
    }
    try {
      await tx.query(
        `update applications set loan_purpose = $2, requested_amount = $3, tenure_months = $4,
           preferred_product_id = $5, preferred_partner_id = $6, credit_score_band = $7, credit_concerns = $8 where id = $1`,
        [id, d.loanPurpose, d.requestedAmount, d.tenureMonths, d.preferredProductId || null, partnerId, d.creditScoreBand, d.creditConcerns],
      );
    } catch (e) {
      if (pgCode(e) === PgCodes.uniqueViolation) throw new AppError("You already have a draft for that loan purpose. Continue that one instead.", "duplicate");
      throw e;
    }
    await advance(tx, id, 5);
  });
}

export async function saveProperty(user: Actor, id: string, d: z.infer<typeof propertySchema>) {
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    const identified = d.propertyIdentified === "yes";
    await tx.query(
      `insert into property_details (application_id, property_identified, property_type, construction_stage, seller_type, city, state, pincode, estimated_value, down_payment, land_area_acres, applicant_is_agriculturist)
       values ($1,$2,$3,$4,$5,nullif($6,''),nullif($7,''),nullif($8,''),$9,$10,$11,$12)
       on conflict (application_id) do update set property_identified = excluded.property_identified,
         property_type = excluded.property_type, construction_stage = excluded.construction_stage,
         seller_type = excluded.seller_type, city = excluded.city, state = excluded.state, pincode = excluded.pincode,
         estimated_value = excluded.estimated_value, down_payment = excluded.down_payment,
         land_area_acres = excluded.land_area_acres, applicant_is_agriculturist = excluded.applicant_is_agriculturist`,
      [id, identified, identified ? d.propertyType : null, d.constructionStage ?? null, d.sellerType ?? null,
       d.city ?? "", d.state ?? "", d.pincode ?? "", d.estimatedValue && d.estimatedValue > 0 ? d.estimatedValue : null, d.downPayment,
       typeof d.landAreaAcres === "number" ? d.landAreaAcres : null,
       d.applicantIsAgriculturist === "yes" ? true : d.applicantIsAgriculturist === "no" ? false : null],
    );
    await advance(tx, id, 6);
  });
}

/** Step 6 for personal loans: what the money is for (no property involved). */
export async function saveLoanUse(user: Actor, id: string, d: z.infer<typeof loanUseSchema>) {
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    await tx.query("update applications set loan_use = $2 where id = $1", [id, d.loanUse]);
    await advance(tx, id, 6);
  });
}

/** Step 6 for MSME loans. */
export async function saveBusiness(user: Actor, id: string, d: z.infer<typeof businessSchema>) {
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    await tx.query(
      `insert into business_details (application_id, business_name, constitution, industry, years_in_business, annual_turnover,
         annual_net_profit, udyam_registered, gst_registered, collateral_available)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       on conflict (application_id) do update set business_name = excluded.business_name, constitution = excluded.constitution,
         industry = excluded.industry, years_in_business = excluded.years_in_business, annual_turnover = excluded.annual_turnover,
         annual_net_profit = excluded.annual_net_profit, udyam_registered = excluded.udyam_registered,
         gst_registered = excluded.gst_registered, collateral_available = excluded.collateral_available`,
      [id, d.businessName, d.constitution, d.industry, d.yearsInBusiness, d.annualTurnover,
       typeof d.annualNetProfit === "number" ? d.annualNetProfit : null,
       d.udyamRegistered === "yes", d.gstRegistered === "yes", d.collateralAvailable === "yes"],
    );
    await advance(tx, id, 6);
  });
}

export async function saveCoApplicants(user: Actor, id: string, d: z.infer<typeof coApplicantsSchema>) {
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    const has = d.hasCoApplicant === "yes" && d.people.length > 0;
    await tx.query("delete from co_applicants where application_id = $1", [id]);
    if (has) {
      for (const p of d.people) {
        await tx.query(
          `insert into co_applicants (application_id, full_name, relationship, date_of_birth, employment_type, monthly_net_income, existing_monthly_emis)
           values ($1,$2,$3,$4,$5,$6,$7)`,
          [id, p.fullName, p.relationship, p.dateOfBirth, p.employmentType, p.monthlyNetIncome, p.existingMonthlyEmis],
        );
      }
    }
    await tx.query("update applications set has_co_applicant = $2 where id = $1", [id, has]);
    await advance(tx, id, 7);
  });
}

export async function markDocumentsStepSeen(user: Actor, id: string) {
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    await advance(tx, id, 8);
  });
}

/* ------------------------------------------------------------------ checklist & completeness */

export function checklistFor(full: FullApplication): ChecklistItem[] {
  const primaryIncome = full.incomes.find((i) => !i.co_applicant_id);
  return buildChecklist({
    purpose: full.app.loan_purpose,
    employmentType: primaryIncome?.employment_type ?? null,
    residentialStatus: full.applicant?.residential_status ?? null,
    hasCoApplicant: full.app.has_co_applicant,
    propertyIdentified: full.property?.property_identified ?? false,
    business: full.business
      ? { udyamRegistered: full.business.udyam_registered, gstRegistered: full.business.gst_registered, constitution: full.business.constitution }
      : null,
  });
}

export interface ChecklistStatus extends ChecklistItem {
  state: "missing" | "uploaded" | "accepted" | "rejected" | "blocked";
  latest: FullApplication["documents"][number] | null;
}

export function checklistStatus(full: FullApplication): ChecklistStatus[] {
  return checklistFor(full).map((item) => {
    const latest = full.documents.find((d) => d.doc_type === item.key) ?? null;
    let state: ChecklistStatus["state"] = "missing";
    if (latest) {
      if (latest.scan_status === "infected" || latest.scan_status === "error") state = "blocked";
      else if (latest.review_status === "accepted") state = "accepted";
      else if (latest.review_status === "rejected") state = "rejected";
      else state = "uploaded";
    }
    return { ...item, state, latest };
  });
}

export function missingSections(full: FullApplication): string[] {
  const missing: string[] = [];
  if (!full.applicant) missing.push("Basic details");
  if (!full.incomes.some((i) => !i.co_applicant_id)) missing.push("Employment and income");
  if (!full.app.requested_amount || !full.app.tenure_months) missing.push("Loan requirements");
  const purpose = full.app.loan_purpose;
  if (purpose === "personal") {
    if (!full.app.loan_use) missing.push("What the loan is for");
  } else if (purpose === "msme_business") {
    if (!full.business) missing.push("Business details");
  } else if (!full.property) {
    missing.push(purpose === "agricultural_land" ? "Land details" : purpose === "plot_purchase" ? "Plot details" : "Property details");
  }
  if (!full.app.credit_score_band) missing.push("Credit history (in loan requirements)");
  if (full.app.current_step < 5) missing.push("Existing loans (confirm even if none)");
  if (full.app.current_step < 8) missing.push("Co-applicant (choose yes or no)");
  return missing;
}

/* ------------------------------------------------------------------ consent + submission */

export async function recordConsents(user: Actor, id: string, given: ConsentType[], ipHash: string | null, ua: string | null) {
  const required = (Object.keys(CONSENTS) as ConsentType[]).filter((k) => CONSENTS[k].required);
  const missing = required.filter((k) => !given.includes(k));
  if (missing.length) throw new AppError("Please accept all required consents to continue", "validation");
  await withTx({ userId: user.id }, async (tx) => {
    await editableDraft(tx, user, id);
    for (const k of given) {
      const c = CONSENTS[k];
      await tx.query(
        `insert into user_consents (user_id, application_id, consent_type, consent_version, text_sha256, granted, user_agent, ip_hash)
         values ($1,$2,$3,$4,$5,true,$6,$7)`,
        [user.id, id, k, c.version, sha256(c.text), ua?.slice(0, 200) ?? null, ipHash],
      );
    }
    await audit(tx, { actorUserId: user.id, action: "consent.grant", entityType: "application", entityId: id, applicationId: id, metadata: { types: given } });
    await advance(tx, id, 9);
  });
}

export async function hasCurrentConsents(tx: Tx, userId: string, appId: string): Promise<boolean> {
  const rows = await many<{ consent_type: string }>(
    tx,
    `select distinct consent_type from user_consents
     where user_id = $1 and application_id = $2 and granted and withdrawn_at is null`,
    [userId, appId],
  );
  const have = new Set(rows.map((r) => r.consent_type));
  return (Object.keys(CONSENTS) as ConsentType[]).filter((k) => CONSENTS[k].required).every((k) => have.has(k));
}

/**
 * Submit a draft. Idempotent on `idempotencyKey`: a double click or a retried
 * request returns the same result instead of a second submission.
 */
export async function submitApplication(user: Actor, id: string, idempotencyKey: string): Promise<{ reference: string; status: ApplicationStatus; alreadySubmitted: boolean }> {
  const prior = await withTx({ userId: user.id }, (tx) =>
    one<{ id: string; reference_no: string; status: ApplicationStatus }>(
      tx,
      "select id, reference_no, status from applications where submit_idempotency_key = $1 and user_id = $2",
      [idempotencyKey, user.id],
    ),
  );
  if (prior) {
    if (prior.id !== id) throw new AppError("This submission key belongs to another application", "validation");
    return { reference: prior.reference_no, status: prior.status, alreadySubmitted: true };
  }

  const full = await getOwnApplication(user, id);
  if (full.app.status !== "draft") return { reference: full.app.reference_no, status: full.app.status, alreadySubmitted: true };
  const missing = missingSections(full);
  if (missing.length) throw new AppError(`Please complete: ${missing.join(", ")}`, "incomplete");

  const result = await withTx({ userId: user.id, statusSource: "customer" }, async (tx) => {
    if (!(await hasCurrentConsents(tx, user.id, id))) throw new AppError("Please review and accept the consents first", "incomplete");
    try {
      await tx.query("update applications set submit_idempotency_key = $2, submitted_at = now(), retention_until = (now() + interval '8 years')::date where id = $1", [id, idempotencyKey]);
    } catch (e) {
      if (pgCode(e) === PgCodes.uniqueViolation) throw new AppError("Already submitted", "duplicate");
      throw e;
    }
    await transition(tx, id, "submitted", "customer", user.id, "Submitted by customer");
    await audit(tx, { actorUserId: user.id, action: "application.submit", entityType: "application", entityId: id, applicationId: id });
    return full.app.reference_no;
  });

  // Platform evaluates documents and opens tasks for anything missing.
  const status = await reevaluateDocuments(id, user.id);
  await notify("application_received", { ref: result }, { userId: user.id, applicationId: id, dedupeKey: `received:${id}` });
  return { reference: result, status, alreadySubmitted: false };
}

/** After submission or a new upload: move between documents_pending/received and keep customer tasks in sync. */
export async function reevaluateDocuments(appId: string, actorId: string | null): Promise<ApplicationStatus> {
  return withTx({ system: true, statusSource: "platform" }, async (tx) => {
    const full = await loadApplication(tx, appId);
    if (!full) throw new AppError("Application not found", "not_found");
    const items = checklistStatus(full);
    const outstanding = items.filter((i) => i.required && (i.state === "missing" || i.state === "rejected" || i.state === "blocked"));

    const openDocTasks = full.tasks.filter((t) => t.status === "open" && t.doc_type && t.responsible === "customer");
    for (const t of openDocTasks) {
      if (!outstanding.some((o) => o.key === t.doc_type)) {
        await tx.query("update application_tasks set status = 'done', completed_at = now() where id = $1", [t.id]);
      }
    }
    if (full.app.status === "draft") return full.app.status;
    for (const o of outstanding) {
      if (!openDocTasks.some((t) => t.doc_type === o.key)) {
        await tx.query(
          `insert into application_tasks (application_id, title, detail, responsible, doc_type) values ($1,$2,$3,'customer',$4)`,
          [appId, `Upload: ${o.label}`, o.state === "rejected" ? `Previous upload was not accepted. ${o.latest?.review_note ?? ""}`.trim() : o.hint, o.key],
        );
      }
    }

    const s = full.app.status;
    let next: ApplicationStatus | null = null;
    if (s === "submitted") next = outstanding.length ? "documents_pending" : "documents_received";
    else if (s === "documents_pending" && !outstanding.length) next = "documents_received";
    // A rejected or removed document reopens the documents stage before verification completes.
    else if ((s === "documents_received" || s === "verification_in_progress") && outstanding.length) next = "documents_pending";
    if (next) await transition(tx, appId, next, "platform", actorId, outstanding.length ? `${outstanding.length} document(s) still needed` : "All required documents uploaded");
    return next ?? s;
  });
}

export async function requestWithdrawal(user: Actor, id: string, reason: string) {
  const discarded = await withTx({ userId: user.id, statusSource: "customer" }, async (tx) => {
    const a = await one<{ status: ApplicationStatus }>(tx, "select status from applications where id = $1 and user_id = $2", [id, user.id]);
    if (!a) throw new AppError("Application not found", "not_found");
    if (a.status === "draft") {
      // Drafts are simply discarded: nothing has been shared with anyone.
      await tx.query("delete from applications where id = $1 and status = 'draft'", [id]);
      await audit(tx, { actorUserId: user.id, action: "application.discard_draft", entityType: "application", entityId: id });
      return true;
    }
    await transition(tx, id, "withdrawal_requested", "customer", user.id, reason.slice(0, 300) || "Customer requested withdrawal");
    await audit(tx, { actorUserId: user.id, action: "application.withdrawal_request", entityType: "application", entityId: id, applicationId: id });
    return false;
  });
  if (discarded) return;
  // Customers can't create internal tasks directly; the platform opens one for the ops team.
  await withTx({ system: true }, (tx) =>
    tx.query(
      `insert into application_tasks (application_id, title, detail, responsible)
       values ($1, 'Close application as requested', 'Confirm the withdrawal and tell the lender if it was already sent.', 'platform')`,
      [id],
    ),
  );
}
