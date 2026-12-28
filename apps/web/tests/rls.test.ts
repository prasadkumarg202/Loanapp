import { describe, expect, it } from "vitest";
import { many, one, withTx } from "@loanapp/db";
import { AppError, getOwnApplication, submitApplication } from "@/server/applications/service";
import { createDownloadUrl, createUploadIntent, uploadWithIntent } from "@/server/documents/service";
import { addNote, assignApplication, getStaffApplication } from "@/server/admin/service";
import { PDF, completeDraft, owner, signUp, staff } from "./helpers";

describe("row-level security", () => {
  it("anonymous requests see no personal data but can read the published catalogue", async () => {
    const profiles = await withTx({}, (tx) => many(tx, "select * from profiles"));
    const apps = await withTx({}, (tx) => many(tx, "select * from applications"));
    const products = await withTx({}, (tx) => many(tx, "select * from lender_products"));
    expect(profiles).toHaveLength(0);
    expect(apps).toHaveLength(0);
    expect(products.length).toBeGreaterThan(0);
  });

  it("a customer cannot read or change another customer's application", async () => {
    const a = await signUp();
    const b = await signUp();
    const id = await completeDraft(a);

    await expect(getOwnApplication(b, id)).rejects.toBeInstanceOf(AppError);
    const seen = await withTx({ userId: b.id }, (tx) => one(tx, "select id from applications where id = $1", [id]));
    expect(seen).toBeNull();
    const updated = await withTx({ userId: b.id }, (tx) => tx.query("update applications set requested_amount = 1 where id = $1", [id]));
    expect(updated.rowCount).toBe(0);
    const children = await withTx({ userId: b.id }, (tx) => many(tx, "select * from applicants where application_id = $1", [id]));
    expect(children).toHaveLength(0);
    // Inserting a child row into someone else's application is refused outright.
    await expect(
      withTx({ userId: b.id }, (tx) => tx.query("insert into liability_records (application_id, liability_type, monthly_emi) values ($1, 'other', 1)", [id])),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("a customer cannot create an application owned by someone else", async () => {
    const a = await signUp();
    const b = await signUp();
    await expect(
      withTx({ userId: b.id }, (tx) => tx.query("insert into applications (user_id, loan_purpose) values ($1, 'purchase')", [a.id])),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("support agents see the application but not its documents; reviewers see both", async () => {
    const cust = await signUp();
    const id = await completeDraft(cust);
    const t = await createUploadIntent(cust, id, "identity_proof");
    const up = await uploadWithIntent(cust.id, t.token, { name: "id.pdf", bytes: PDF });
    expect(up.ok).toBe(true);

    const support = await staff("support_agent");
    const view = await getStaffApplication(support, id);
    expect(view?.app.id).toBe(id);
    expect(view?.documents).toHaveLength(0);
    await expect(createDownloadUrl(support, (up as { documentId: string }).documentId)).rejects.toBeInstanceOf(AppError);

    const reviewer = await staff("document_reviewer");
    const rv = await getStaffApplication(reviewer, id);
    expect(rv?.documents).toHaveLength(1);
  });

  it("partner managers can't see applications at all", async () => {
    const cust = await signUp();
    const id = await completeDraft(cust);
    const pm = await staff("partner_manager");
    const rows = await withTx({ userId: pm.id }, (tx) => many(tx, "select id from applications where id = $1", [id]));
    expect(rows).toHaveLength(0);
  });

  it("loan officers only see unassigned applications or their own", async () => {
    const cust = await signUp();
    const id = await completeDraft(cust);
    const lo1 = await staff("loan_officer");
    const lo2 = await staff("loan_officer");
    expect(await withTx({ userId: lo2.id }, (tx) => one(tx, "select id from applications where id = $1", [id]))).not.toBeNull();
    const ops = await staff("operations_manager");
    await assignApplication(ops, id, lo1.id);
    expect(await withTx({ userId: lo1.id }, (tx) => one(tx, "select id from applications where id = $1", [id]))).not.toBeNull();
    expect(await withTx({ userId: lo2.id }, (tx) => one(tx, "select id from applications where id = $1", [id]))).toBeNull();
  });

  it("internal notes are invisible to the customer", async () => {
    const cust = await signUp();
    const id = await completeDraft(cust);
    const ops = await staff("operations_manager");
    await addNote(ops, id, "Internal: check employer");
    const asCustomer = await withTx({ userId: cust.id }, (tx) => many(tx, "select * from application_notes where application_id = $1", [id]));
    expect(asCustomer).toHaveLength(0);
    const asOps = await withTx({ userId: ops.id }, (tx) => many(tx, "select * from application_notes where application_id = $1", [id]));
    expect(asOps).toHaveLength(1);
  });

  it("audit log rows can't be edited or deleted, even by the owner role", async () => {
    const before = await owner(async (c) => (await c.query("select count(*)::int n, max(id) m from audit_logs")).rows[0]);
    // Standard hosts: the append-only trigger raises. Single-role hosts: forced RLS has no update/delete policy, so nothing matches.
    for (const sql of ["update audit_logs set action = 'x'", "delete from audit_logs"]) {
      const outcome = await owner((c) => c.query(sql)).then((r) => r.rowCount, (e: Error) => e.message);
      expect(outcome === 0 || /append-only/.test(String(outcome))).toBe(true);
    }
    const after = await owner(async (c) => (await c.query("select count(*)::int n, max(id) m from audit_logs where action <> 'x'")).rows[0]);
    expect(after).toEqual(before);
  });

  it("lender decision statuses can't be set by staff or platform code", async () => {
    const cust = await signUp();
    const id = await completeDraft(cust);
    await submitApplication(cust, id, crypto.randomUUID());
    const admin = await staff("super_admin");
    for (const status of ["approved", "declined", "disbursed", "lender_review"]) {
      await expect(
        withTx({ userId: admin.id, statusSource: "staff" }, (tx) => tx.query("update applications set status = $2 where id = $1", [id, status])),
      ).rejects.toThrow(/authorised lender update/);
      await expect(
        withTx({ system: true, statusSource: "platform" }, (tx) => tx.query("update applications set status = $2 where id = $1", [id, status])),
      ).rejects.toThrow(/authorised lender update/);
    }
  });
});
