import "server-only";
import { randomUUID } from "node:crypto";
import { many, one, pgCode, PgCodes, withTx } from "@/server/db";
import type { ApplicationStatus } from "@/lib/domain";
import { audit } from "../audit";
import { AppError, transition, type Actor } from "../applications/service";
import { loadApplication } from "../applications/repo";
import { canTransition } from "../applications/state";
import { notify } from "../notifications/service";
import { callWithPolicy } from "./policy";
import { getAdapter } from "./registry";
import { signSandboxWebhook } from "./sandbox";
import { LENDER_STATUS_MAP, LenderError, type LenderApplicationPayload } from "./types";

/**
 * Send a verified application to its chosen lender partner. Only partners that
 * are authorised (or the sandbox) with a registered adapter can receive one.
 * Safe to retry: the idempotency key is per application+partner.
 */
export async function submitToLender(actor: Actor, applicationId: string): Promise<{ externalReference: string | null; sandbox: boolean }> {
  const ctx = await withTx({ userId: actor.id }, async (tx) => {
    const full = await loadApplication(tx, applicationId);
    if (!full) throw new AppError("Application not found", "not_found");
    if (full.app.status !== "verification_in_progress") throw new AppError("Only verified applications can be sent to a lender", "invalid_state");
    const partnerId = full.app.preferred_partner_id;
    const partner = partnerId
      ? await one<{ id: string; name: string; authorization_status: string; integration_status: string; adapter_key: string | null }>(
          tx, "select id, name, authorization_status, integration_status, adapter_key from lender_partners where id = $1", [partnerId])
      : await one<{ id: string; name: string; authorization_status: string; integration_status: string; adapter_key: string | null }>(
          tx, "select id, name, authorization_status, integration_status, adapter_key from lender_partners where adapter_key = 'sandbox' limit 1");
    if (!partner) throw new AppError("No lender partner selected", "validation");
    const routable =
      (partner.authorization_status === "authorized" && partner.integration_status === "live") ||
      (partner.authorization_status === "sandbox" && partner.integration_status === "sandbox");
    if (!routable || !getAdapter(partner.adapter_key)) {
      throw new AppError(`${partner.name} is not an authorised, integrated partner. Applications can't be sent to it.`, "forbidden");
    }
    const consent = await one<{ id: string }>(tx,
      "select id from user_consents where application_id = $1 and consent_type = 'share_with_lender' and granted and withdrawn_at is null order by granted_at desc limit 1",
      [applicationId]);
    if (!consent) throw new AppError("Customer has not consented to sharing with a lender", "forbidden");
    return { full, partner, consentId: consent.id };
  });

  const { full, partner } = ctx;
  const adapter = getAdapter(partner.adapter_key)!;
  const idempotencyKey = `${applicationId}:${partner.id}`;
  const correlationId = randomUUID();

  const submission = await withTx({ userId: actor.id }, async (tx) => {
    try {
      return await one<{ id: string; status: string; external_reference: string | null }>(
        tx,
        `insert into lender_submissions (application_id, partner_id, idempotency_key, correlation_id)
         values ($1,$2,$3,$4) returning id, status, external_reference`,
        [applicationId, partner.id, idempotencyKey, correlationId],
      );
    } catch (e) {
      if (pgCode(e) !== PgCodes.uniqueViolation) throw e;
      return null;
    }
  }) ?? (await withTx({ userId: actor.id }, (tx) =>
    one<{ id: string; status: string; external_reference: string | null }>(tx, "select id, status, external_reference from lender_submissions where idempotency_key = $1", [idempotencyKey]),
  ));
  if (!submission) throw new AppError("Could not record submission", "validation");
  if (submission.status === "accepted") return { externalReference: submission.external_reference, sandbox: adapter.isSandbox };

  const primary = full.incomes.filter((i) => !i.co_applicant_id);
  const payload: LenderApplicationPayload = {
    platformReference: full.app.reference_no,
    loanPurpose: full.app.loan_purpose,
    requestedAmount: full.app.requested_amount ?? 0,
    tenureMonths: full.app.tenure_months ?? 0,
    applicant: {
      fullName: full.applicant!.full_name,
      dateOfBirth: full.applicant!.date_of_birth,
      phone: full.applicant!.phone,
      email: full.applicant!.email,
      city: full.applicant!.city,
      state: full.applicant!.state,
      pincode: full.applicant!.pincode,
      residentialStatus: full.applicant!.residential_status,
    },
    income: primary.map((i) => ({ employmentType: i.employment_type, monthlyNetIncome: i.monthly_net_income, otherMonthlyIncome: i.other_monthly_income })),
    existingMonthlyEmis: full.liabilities.reduce((s, l) => s + l.monthly_emi, 0),
    property: full.property
      ? {
          identified: full.property.property_identified,
          type: full.property.property_type,
          city: full.property.city,
          estimatedValue: full.property.estimated_value,
          downPayment: full.property.down_payment,
          landAreaAcres: full.property.land_area_acres,
        }
      : null,
    loanUse: full.app.loan_use,
    business: full.business
      ? {
          name: full.business.business_name,
          constitution: full.business.constitution,
          industry: full.business.industry,
          yearsInBusiness: full.business.years_in_business,
          annualTurnover: full.business.annual_turnover,
          annualNetProfit: full.business.annual_net_profit,
          udyamRegistered: full.business.udyam_registered,
          gstRegistered: full.business.gst_registered,
          collateralAvailable: full.business.collateral_available,
        }
      : null,
    selfDeclaredCredit: { band: full.app.credit_score_band, concerns: full.app.credit_concerns ?? [] },
    coApplicantCount: full.coApplicants.length,
    consentReference: ctx.consentId,
  };

  let attempts = 0;
  try {
    const res = await callWithPolicy(() => adapter.submitApplication(payload, { correlationId, idempotencyKey }), {
      adapterKey: adapter.key,
      idempotent: true,
      timeoutMs: 15_000,
      log: () => void attempts++,
    });
    await withTx({ system: true, statusSource: "platform" }, async (tx) => {
      await tx.query(
        `update lender_submissions set status = $2, external_reference = $3, attempts = attempts + $4, last_error = null where id = $1`,
        [submission.id, res.accepted ? "accepted" : "rejected", res.externalReference, attempts],
      );
      if (res.accepted) {
        await transition(tx, applicationId, "submitted_to_lender", "platform", actor.id, `Sent to ${partner.name}${adapter.isSandbox ? " (sandbox)" : ""}`);
      }
      await audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "lender.submit", entityType: "lender_submission", entityId: submission.id, applicationId, correlationId, metadata: { partner: partner.name, accepted: res.accepted, sandbox: adapter.isSandbox } });
    });
    if (res.accepted) {
      await notify("partner_contact", { ref: full.app.reference_no, partner: partner.name }, { userId: full.app.user_id, applicationId, dedupeKey: `partner:${submission.id}` });
    }
    return { externalReference: res.externalReference, sandbox: adapter.isSandbox };
  } catch (err) {
    const msg = err instanceof LenderError ? `${err.code}: ${err.message}` : (err as Error).message;
    await withTx({ userId: actor.id }, async (tx) => {
      await tx.query("update lender_submissions set status = 'failed', attempts = attempts + $2, last_error = $3 where id = $1", [submission.id, Math.max(1, attempts), msg.slice(0, 300)]);
      await audit(tx, { actorUserId: actor.id, action: "lender.submit_failed", entityType: "lender_submission", entityId: submission.id, applicationId, correlationId, metadata: { error: msg.slice(0, 200) } });
    });
    throw new AppError(`Lender submission failed: ${msg}`, "validation");
  }
}

export type WebhookOutcome = { status: 200 | 202 | 400 | 401 | 404; body: { ok: boolean; duplicate?: boolean; error?: string } };

/**
 * Inbound lender webhook. Signature verified over the raw body; every event is
 * stored once (provider,event_id unique) so replays are acknowledged but ignored.
 */
export async function processLenderWebhook(providerKey: string, rawBody: string, headers: Headers): Promise<WebhookOutcome> {
  const adapter = getAdapter(providerKey);
  if (!adapter) return { status: 404, body: { ok: false, error: "unknown provider" } };

  let event;
  try {
    event = adapter.parseWebhook(rawBody, headers);
  } catch (e) {
    let eventId = "unparsed";
    try {
      eventId = String((JSON.parse(rawBody) as { externalEventId?: string }).externalEventId ?? "unparsed");
    } catch {
      /* body isn't JSON */
    }
    await withTx({ system: true }, (tx) =>
      tx.query(
        `insert into integration_webhook_events (provider, event_id, signature_valid, payload, status, error)
         values ($1, $2, false, '{}'::jsonb, 'rejected', $3) on conflict (provider, event_id) do nothing`,
        [providerKey, `rejected:${eventId}:${Date.now()}`, (e as Error).message.slice(0, 200)],
      ),
    );
    return { status: 401, body: { ok: false, error: "verification failed" } };
  }

  return withTx({ system: true, statusSource: "lender" }, async (tx) => {
    const inserted = await one<{ id: string }>(
      tx,
      `insert into integration_webhook_events (provider, event_id, signature_valid, payload)
       values ($1,$2,true,$3) on conflict (provider, event_id) do nothing returning id`,
      [providerKey, event.externalEventId, JSON.stringify({ lenderStatus: event.lenderStatus, externalReference: event.externalReference, occurredAt: event.occurredAt })],
    );
    if (!inserted) return { status: 200, body: { ok: true, duplicate: true } };

    const sub = await one<{ id: string; application_id: string }>(
      tx,
      `select s.id, s.application_id from lender_submissions s join lender_partners p on p.id = s.partner_id
       where s.external_reference = $1 and p.adapter_key = $2`,
      [event.externalReference, providerKey],
    );
    if (!sub) {
      await tx.query("update integration_webhook_events set status = 'failed', error = 'unknown reference', processed_at = now() where id = $1", [inserted.id]);
      return { status: 202, body: { ok: false, error: "unknown reference" } };
    }

    const mapped = (LENDER_STATUS_MAP[event.lenderStatus] ?? null) as ApplicationStatus | null;
    await tx.query(
      `insert into lender_status_events (submission_id, application_id, external_event_id, lender_status, mapped_status, message, occurred_at)
       values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`,
      [sub.id, sub.application_id, event.externalEventId, event.lenderStatus, mapped, event.message, event.occurredAt],
    );
    const cur = await one<{ status: ApplicationStatus; user_id: string; reference_no: string }>(tx, "select status, user_id, reference_no from applications where id = $1", [sub.application_id]);
    let applied = false;
    if (mapped && cur && canTransition("lender", cur.status, mapped)) {
      await transition(tx, sub.application_id, mapped, "lender", null, event.message ?? `Lender reported: ${event.lenderStatus}`);
      if (mapped === "additional_info_requested") {
        await tx.query(
          "insert into application_tasks (application_id, title, detail, responsible) values ($1, 'Lender needs more information', $2, 'customer')",
          [sub.application_id, event.message ?? "Our team will contact you with details."],
        );
      }
      applied = true;
    }
    await tx.query(
      "update integration_webhook_events set status = 'processed', processed_at = now(), error = $2 where id = $1",
      [inserted.id, applied ? null : `not applied (status ${cur?.status} → ${mapped ?? event.lenderStatus})`],
    );
    await audit(tx, { actorUserId: null, action: "lender.status_event", entityType: "application", entityId: sub.application_id, applicationId: sub.application_id, metadata: { provider: providerKey, lenderStatus: event.lenderStatus, applied } });
    if (applied && cur) {
      // Notification after commit would be ideal; dedupe key makes a retry harmless.
      queueMicrotask(() => {
        void notify("status_update", { ref: cur.reference_no }, { userId: cur.user_id, applicationId: sub.application_id, dedupeKey: `lse:${event.externalEventId}` }).catch(() => undefined);
      });
    }
    return { status: 200, body: { ok: true } };
  });
}

/** SANDBOX ONLY: build a correctly signed webhook as the sandbox lender would, for demos and tests. */
export async function simulateSandboxEvent(actor: Actor, applicationId: string, lenderStatus: string, message?: string) {
  const sub = await withTx({ userId: actor.id }, (tx) =>
    one<{ external_reference: string | null; adapter_key: string | null }>(
      tx,
      `select s.external_reference, p.adapter_key from lender_submissions s join lender_partners p on p.id = s.partner_id
       where s.application_id = $1 and s.status = 'accepted'`,
      [applicationId],
    ),
  );
  if (!sub?.external_reference || sub.adapter_key !== "sandbox") throw new AppError("Only sandbox submissions can be simulated", "forbidden");
  const body = JSON.stringify({
    externalEventId: `sbx_${randomUUID()}`,
    externalReference: sub.external_reference,
    lenderStatus,
    message: message ? `[Sandbox] ${message}` : `[Sandbox] Simulated '${lenderStatus}' update`,
    occurredAt: new Date().toISOString(),
  });
  await withTx({ userId: actor.id }, (tx) =>
    audit(tx, { actorUserId: actor.id, actorRoles: actor.roles, action: "sandbox.simulate_event", entityType: "application", entityId: applicationId, applicationId, metadata: { lenderStatus } }),
  );
  return processLenderWebhook("sandbox", body, new Headers(signSandboxWebhook(body)));
}

export async function integrationHealth() {
  const errors = await withTx({ system: true }, (tx) =>
    many<{ provider: string; failed: number; rejected: number }>(
      tx,
      `select provider, count(*) filter (where status = 'failed')::int as failed, count(*) filter (where status = 'rejected')::int as rejected
       from integration_webhook_events where received_at > now() - interval '7 days' group by provider`,
    ),
  );
  return errors;
}
