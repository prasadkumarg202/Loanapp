import { describe, expect, it } from "vitest";
import { many, withTx } from "@loanapp/db";
import { normalizeIndianMobile, requestOtp, resolveSession, revokeSession, verifyOtp } from "@/server/auth/otp";
import { createDownloadUrl, createUploadIntent, readForDownload, uploadWithIntent } from "@/server/documents/service";
import { signToken } from "@/server/crypto";
import { notify } from "@/server/notifications/service";
import { can } from "@/server/auth/permissions";
import { canTransition } from "@/server/applications/state";
import { EICAR, PDF, PNG, completeDraft, owner, signUp, staff, uniquePhone } from "./helpers";

describe("OTP authentication", () => {
  it("normalises Indian mobile formats", () => {
    expect(normalizeIndianMobile("98765 43210")).toBe("+919876543210");
    expect(normalizeIndianMobile("+91-9876543210")).toBe("+919876543210");
    expect(normalizeIndianMobile("09876543210")).toBe("+919876543210");
    expect(normalizeIndianMobile("5876543210")).toBeNull();
    expect(normalizeIndianMobile("12345")).toBeNull();
  });

  it("never stores the code in plain text or in notification logs", async () => {
    const phone = uniquePhone();
    const r = await requestOtp(phone, null);
    if (!r.ok) throw new Error("expected ok");
    const rows = await owner((c) => c.query("select code_hash from auth_otp_challenges where id = $1", [r.challengeId]));
    expect(rows.rows[0].code_hash).not.toContain(r.devCode);
    const logs = await owner((c) => c.query("select preview from notification_logs where dedupe_key like $1", [`otp:${r.challengeId}%`]));
    expect(logs.rows[0].preview).toBe("Login code sent");
    expect(JSON.stringify(logs.rows)).not.toContain(r.devCode!);
  });

  it("locks a challenge after five wrong codes", async () => {
    const r = await requestOtp(uniquePhone(), null);
    if (!r.ok) throw new Error("expected ok");
    const wrong = r.devCode === "000000" ? "111111" : "000000";
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await verifyOtp(r.challengeId, wrong, null)) as { ok: false; error: string });
    expect(results.at(-1)!.error).toBe("too_many_attempts");
    expect(await verifyOtp(r.challengeId, r.devCode!, null)).toMatchObject({ ok: false, error: "too_many_attempts" });
  });

  it("rejects expired and reused codes", async () => {
    const r = await requestOtp(uniquePhone(), null);
    if (!r.ok) throw new Error("expected ok");
    await owner((c) => c.query("update auth_otp_challenges set expires_at = now() - interval '1 second' where id = $1", [r.challengeId]));
    expect(await verifyOtp(r.challengeId, r.devCode!, null)).toMatchObject({ error: "expired" });

    const r2 = await requestOtp(uniquePhone(), null);
    if (!r2.ok) throw new Error("expected ok");
    expect((await verifyOtp(r2.challengeId, r2.devCode!, null)).ok).toBe(true);
    expect(await verifyOtp(r2.challengeId, r2.devCode!, null)).toMatchObject({ ok: false, error: "invalid_code" });
  });

  it("rate-limits code requests per number", async () => {
    const phone = uniquePhone();
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await requestOtp(phone, null));
    expect(results.slice(0, 3).every((r) => r.ok)).toBe(true);
    expect(results[3]).toEqual({ ok: false, error: "rate_limited" });
  });

  it("resolves and revokes sessions", async () => {
    const u = await signUp();
    expect((await resolveSession(u.token))?.id).toBe(u.id);
    await revokeSession(u.token);
    expect(await resolveSession(u.token)).toBeNull();
    expect(await resolveSession("not-a-real-token-but-long-enough")).toBeNull();
  });
});

describe("documents", () => {
  it("accepts PDFs and images by content, rejects everything else", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    const intent = async () => (await createUploadIntent(u, id, "salary_slips")).token;
    expect((await uploadWithIntent(u.id, await intent(), { name: "slip.pdf", bytes: PDF })).ok).toBe(true);
    expect((await uploadWithIntent(u.id, await intent(), { name: "photo.png", bytes: PNG })).ok).toBe(true);
    expect(await uploadWithIntent(u.id, await intent(), { name: "evil.pdf", bytes: Buffer.from("<html><script>alert(1)</script>") })).toMatchObject({ code: "bad_type" });
    expect(await uploadWithIntent(u.id, await intent(), { name: "big.pdf", bytes: Buffer.concat([PDF, Buffer.alloc(11 * 1024 * 1024)]) })).toMatchObject({ code: "too_large" });
    expect(await uploadWithIntent(u.id, await intent(), { name: "empty.pdf", bytes: Buffer.alloc(0) })).toMatchObject({ code: "empty" });
  });

  it("blocks malware and active PDF content", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    const t1 = (await createUploadIntent(u, id, "bank_statements")).token;
    expect(await uploadWithIntent(u.id, t1, { name: "x.pdf", bytes: Buffer.concat([PDF, EICAR]) })).toMatchObject({ code: "infected" });
    const t2 = (await createUploadIntent(u, id, "bank_statements")).token;
    expect(await uploadWithIntent(u.id, t2, { name: "js.pdf", bytes: Buffer.from("%PDF-1.4\n<< /JavaScript (app.alert(1)) >>") })).toMatchObject({ code: "infected" });
    const docs = await withTx({ userId: u.id }, (tx) => many(tx, "select * from application_documents where application_id = $1", [id]));
    expect(docs).toHaveLength(0);
  });

  it("rejects expired, forged and borrowed upload tokens", async () => {
    const u = await signUp();
    const other = await signUp();
    const id = await completeDraft(u);
    const expired = signToken("upload", { u: u.id, a: id, d: "identity_proof", n: "x" }, -1);
    expect(await uploadWithIntent(u.id, expired, { name: "a.pdf", bytes: PDF })).toMatchObject({ code: "expired" });
    const good = (await createUploadIntent(u, id, "identity_proof")).token;
    expect(await uploadWithIntent(other.id, good, { name: "a.pdf", bytes: PDF })).toMatchObject({ code: "invalid_token" });
    expect(await uploadWithIntent(u.id, good.slice(0, -2) + "xx", { name: "a.pdf", bytes: PDF })).toMatchObject({ code: "invalid_token" });
    await expect(createUploadIntent(other, id, "identity_proof")).rejects.toMatchObject({ code: "not_found" });
  });

  it("download links are per-user, short-lived and logged", async () => {
    const u = await signUp();
    const other = await signUp();
    const id = await completeDraft(u);
    const up = await uploadWithIntent(u.id, (await createUploadIntent(u, id, "identity_proof")).token, { name: "id.pdf", bytes: PDF });
    const docId = (up as { documentId: string }).documentId;
    const url = await createDownloadUrl(u, docId);
    const token = new URL(url, "http://x").searchParams.get("t")!;
    const ok = await readForDownload(u, docId, token);
    expect(ok.ok && ok.bytes.equals(PDF)).toBe(true);
    expect(await readForDownload(other, docId, token)).toMatchObject({ ok: false, status: 403 });
    const expired = signToken("download", { u: u.id, doc: docId }, -1);
    expect(await readForDownload(u, docId, expired)).toMatchObject({ ok: false, status: 410 });
    await expect(createDownloadUrl(other, docId)).rejects.toMatchObject({ code: "not_found" });
    const auditor = await staff("auditor");
    const logs = await withTx({ userId: auditor.id }, (tx) => many<{ metadata: unknown }>(tx, "select metadata from audit_logs where action = 'document.download' and entity_id = $1", [docId]));
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toMatch(/%PDF/);
  });
});

describe("notifications", () => {
  it("suppresses duplicates and reminders without opt-in", async () => {
    const u = await signUp();
    const id = await completeDraft(u);
    await notify("status_update", { ref: "LA-TEST" }, { userId: u.id, applicationId: id, dedupeKey: "dup-test" });
    await notify("status_update", { ref: "LA-TEST" }, { userId: u.id, applicationId: id, dedupeKey: "dup-test" });
    const rows = await owner((c) => c.query("select channel, status, suppressed_reason from notification_logs where dedupe_key like 'dup-test:%'"));
    expect(rows.rows.filter((r) => r.channel === "sms")).toHaveLength(1);
    // No email on file → email suppressed, SMS sent (mock).
    expect(rows.rows.find((r) => r.channel === "sms").status).toBe("mock_sent");
    expect(rows.rows.find((r) => r.channel === "email").suppressed_reason).toBe("no_destination");

    await notify("draft_reminder", { ref: "LA-TEST" }, { userId: u.id, applicationId: id, dedupeKey: `rem-${id}` });
    const rem = await owner((c) => c.query("select status, suppressed_reason from notification_logs where dedupe_key = $1", [`rem-${id}:sms`]));
    expect(rem.rows[0]).toMatchObject({ status: "suppressed", suppressed_reason: "reminders_not_opted_in" });
  });
});

describe("permissions and state machine", () => {
  it("keeps support agents away from documents and exports", () => {
    expect(can(["support_agent"], "documents.view")).toBe(false);
    expect(can(["support_agent"], "reports.export")).toBe(false);
    expect(can(["auditor"], "applications.edit")).toBe(false);
    expect(can(["auditor"], "audit.view")).toBe(true);
    expect(can(["document_reviewer"], "documents.review")).toBe(true);
    expect(can(["partner_manager"], "applications.view")).toBe(false);
  });
  it("only lenders can move to decision statuses", () => {
    expect(canTransition("staff", "verification_in_progress", "approved")).toBe(false);
    expect(canTransition("platform", "submitted_to_lender", "approved")).toBe(false);
    expect(canTransition("lender", "submitted_to_lender", "approved")).toBe(true);
    expect(canTransition("customer", "draft", "submitted")).toBe(true);
    expect(canTransition("customer", "draft", "approved")).toBe(false);
  });
});
