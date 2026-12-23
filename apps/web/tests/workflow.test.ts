import { describe, expect, it } from "vitest";
import { many, one, withTx } from "@loanapp/db";
import { addNote, assignApplication, requestInformation, reviewDocument, staffTransition } from "@/server/admin/service";
import { AppError, getOwnApplication, requestWithdrawal, startApplication, submitApplication } from "@/server/applications/service";
import { createUploadIntent, uploadWithIntent } from "@/server/documents/service";
import { processLenderWebhook, simulateSandboxEvent, submitToLender } from "@/server/lenders/service";
import { signSandboxWebhook } from "@/server/lenders/sandbox";
import { PDF, completeDraft, signUp, staff } from "./helpers";

async function uploadAllRequired(user: Awaited<ReturnType<typeof signUp>>, id: string) {
  const { checklistStatus } = await import("@/server/applications/service");
  const full = await getOwnApplication(user, id);
  for (const item of checklistStatus(full).filter((i) => i.required)) {
    const t = await createUploadIntent(user, id, item.key);
    const r = await uploadWithIntent(user.id, t.token, { name: `${item.key}.pdf`, bytes: PDF });
    expect(r.ok).toBe(true);
  }
}

describe("customer application journey", () => {
  it("resumes the existing draft instead of creating a duplicate", async () => {
    const u = await signUp();
    const a = await startApplication(u, "renovation", false);
    const b = await startApplication(u, "renovation", false);
    expect(b.applicationId).toBe(a.applicationId);
    expect(b.resumed).toBe(true);
  });

  it("refuses to submit an incomplete draft", async () => {
    const u = await signUp();
    const { applicationId } = await startApplication(u, "top_up", false);
    await expect(submitApplication(u, applicationId, crypto.randomUUID())).rejects.toMatchObject({ code: "incomplete" });
  });

  it("submits once even when the request is repeated", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    const key = crypto.randomUUID();
    const first = await submitApplication(u, id, key);
    const again = await submitApplication(u, id, key);
    expect(first.alreadySubmitted).toBe(false);
    expect(again.alreadySubmitted).toBe(true);
    expect(again.reference).toBe(first.reference);
    const hist = await withTx({ userId: u.id }, (tx) => many(tx, "select to_status from application_status_history where application_id = $1 and to_status = 'submitted'", [id]));
    expect(hist).toHaveLength(1);
    expect(first.status).toBe("documents_pending");
    const notices = await withTx({ system: true }, (tx) => many(tx, "select * from notification_logs where application_id = $1 and template_key = 'application_received'", [id]));
    expect(notices.length).toBeGreaterThan(0);
  });

  it("detects a second active application for the same purpose", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    await submitApplication(u, id, crypto.randomUUID());
    await expect(startApplication(u, "purchase", false)).rejects.toMatchObject({ code: "duplicate" });
    const forced = await startApplication(u, "purchase", true);
    expect(forced.applicationId).not.toBe(id);
  });

  it("runs end to end: documents, verification, sandbox lender, webhook decision", async () => {
    const u = await signUp();
    const id = await completeDraft(u, { coApplicant: true });
    const sub = await submitApplication(u, id, crypto.randomUUID());
    expect(sub.status).toBe("documents_pending");

    let full = await getOwnApplication(u, id);
    const customerTasks = full.tasks.filter((t) => t.status === "open" && t.responsible === "customer");
    expect(customerTasks.length).toBeGreaterThan(0);

    await uploadAllRequired(u, id);
    full = await getOwnApplication(u, id);
    expect(full.app.status).toBe("documents_received");
    expect(full.tasks.filter((t) => t.status === "open" && t.responsible === "customer")).toHaveLength(0);

    const ops = await staff("operations_manager");
    const officer = await staff("loan_officer");
    await assignApplication(ops, id, officer.id);
    await addNote(officer, id, "Employer verified by phone");

    const reviewer = await staff("document_reviewer");
    const idDoc = full.documents.find((d) => d.doc_type === "identity_proof")!;
    await reviewDocument(reviewer, idDoc.id, "rejected", "Image is blurred");
    full = await getOwnApplication(u, id);
    expect(full.app.status).toBe("documents_pending");
    expect(full.tasks.some((t) => t.status === "open" && t.doc_type === "identity_proof")).toBe(true);

    const t = await createUploadIntent(u, id, "identity_proof");
    const re = await uploadWithIntent(u.id, t.token, { name: "id-clear.pdf", bytes: PDF });
    expect(re).toMatchObject({ ok: true, version: 2 });
    full = await getOwnApplication(u, id);
    expect(full.app.status).toBe("documents_received");

    await staffTransition(officer, id, "verification_in_progress", "Checks started");
    const sent = await submitToLender(officer, id);
    expect(sent.sandbox).toBe(true);
    expect(sent.externalReference).toMatch(/^SBX-/);
    // Retrying is safe and returns the same reference.
    await expect(submitToLender(officer, id)).rejects.toMatchObject({ code: "invalid_state" });
    const subs = await withTx({ system: true }, (tx) => many(tx, "select * from lender_submissions where application_id = $1", [id]));
    expect(subs).toHaveLength(1);

    full = await getOwnApplication(u, id);
    expect(full.app.status).toBe("submitted_to_lender");

    expect((await simulateSandboxEvent(ops, id, "under_review")).status).toBe(200);
    expect((await simulateSandboxEvent(ops, id, "sanctioned", "Sanction letter issued")).status).toBe(200);
    full = await getOwnApplication(u, id);
    expect(full.app.status).toBe("approved");
    const last = full.history.at(-1)!;
    expect(last.source).toBe("lender");
  });

  it("verifies webhook signatures and ignores replays", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    await submitApplication(u, id, crypto.randomUUID());
    const ops = await staff("operations_manager");
    await owner_moveToVerification(id);
    const r = await submitToLender(ops, id);

    const body = JSON.stringify({ externalEventId: "evt-replay-1", externalReference: r.externalReference, lenderStatus: "under_review", occurredAt: new Date().toISOString() });
    const ok = await processLenderWebhook("sandbox", body, new Headers(signSandboxWebhook(body)));
    expect(ok.status).toBe(200);
    const replay = await processLenderWebhook("sandbox", body, new Headers(signSandboxWebhook(body)));
    expect(replay.body.duplicate).toBe(true);

    const forged = await processLenderWebhook("sandbox", body.replace("under_review", "sanctioned"), new Headers(signSandboxWebhook(body)));
    expect(forged.status).toBe(401);
    const stale = await processLenderWebhook("sandbox", body, new Headers(signSandboxWebhook(body, Math.floor(Date.now() / 1000) - 3600)));
    expect(stale.status).toBe(401);
    const unknown = await processLenderWebhook("not-a-lender", body, new Headers());
    expect(unknown.status).toBe(404);

    const events = await withTx({ system: true }, (tx) => many(tx, "select * from lender_status_events where application_id = $1", [id]));
    expect(events).toHaveLength(1);
    const full = await getOwnApplication(u, id);
    expect(full.app.status).toBe("lender_review");
  });

  it("won't send an application to a lender that isn't authorised", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    const product = await withTx({}, (tx) => one<{ id: string; partner_id: string }>(tx, "select p.id, p.partner_id from lender_products p join lender_partners l on l.id = p.partner_id where l.authorization_status = 'not_authorized' limit 1"));
    await withTx({ userId: u.id }, (tx) => tx.query("update applications set preferred_product_id = $2, preferred_partner_id = $3 where id = $1", [id, product!.id, product!.partner_id]));
    await submitApplication(u, id, crypto.randomUUID());
    await owner_moveToVerification(id);
    const ops = await staff("operations_manager");
    await expect(submitToLender(ops, id)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("handles withdrawal requests and confirmation", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    await submitApplication(u, id, crypto.randomUUID());
    await requestWithdrawal(u, id, "Found another lender");
    let full = await getOwnApplication(u, id);
    expect(full.app.status).toBe("withdrawal_requested");
    const ops = await staff("operations_manager");
    await staffTransition(ops, id, "withdrawn", "Confirmed with customer");
    full = await getOwnApplication(u, id);
    expect(full.app.status).toBe("withdrawn");
    await expect(staffTransition(ops, id, "verification_in_progress", "")).rejects.toBeInstanceOf(AppError);
  });

  it("deletes a draft outright when the customer withdraws it", async () => {
    const u = await signUp();
    const { applicationId } = await startApplication(u, "construction", false);
    await requestWithdrawal(u, applicationId, "");
    await expect(getOwnApplication(u, applicationId)).rejects.toBeInstanceOf(AppError);
  });

  it("staff requests for information create a customer task and notification", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    await submitApplication(u, id, crypto.randomUUID());
    const ops = await staff("operations_manager");
    await requestInformation(ops, id, "Explain the gap in employment", "Between 2022 and 2023", null);
    const full = await getOwnApplication(u, id);
    expect(full.app.status).toBe("additional_info_requested");
    expect(full.tasks.some((t) => t.title.includes("gap in employment") && t.responsible === "customer")).toBe(true);
  });

  it("an unassigned loan officer can't change an application", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    await submitApplication(u, id, crypto.randomUUID());
    const lo = await staff("loan_officer");
    await expect(staffTransition(lo, id, "verification_in_progress", "")).rejects.toThrow();
  });
});

async function owner_moveToVerification(id: string) {
  const { owner } = await import("./helpers");
  await owner((c) => c.query("update applications set status = 'verification_in_progress' where id = $1", [id]));
}
