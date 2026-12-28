import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { one, withTx } from "@loanapp/db";
import { userActivity } from "@/server/admin/service";
import { finishGoogleSignIn, startGoogleSignIn } from "@/server/auth/google";
import { requestOtp, resolveSession, signInWithGoogle, verifyOtp } from "@/server/auth/otp";
import { signUp, staff, uniquePhone } from "./helpers";

const saved = { ...process.env };
beforeAll(() => {
  process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
});
afterAll(() => {
  for (const k of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "ADMIN_PHONES"]) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const idToken = (claims: Record<string, unknown>) => `${b64({ alg: "RS256" })}.${b64(claims)}.sig`;

/** Runs the start step, then a callback with a fake Google token endpoint returning these claims. */
async function googleCallback(claims: (nonce: string) => Record<string, unknown>, opts: { stateOverride?: string } = {}) {
  const { url, cookie } = startGoogleSignIn("/account");
  const u = new URL(url);
  const state = u.searchParams.get("state")!;
  const nonce = u.searchParams.get("nonce")!;
  expect(u.searchParams.get("code_challenge_method")).toBe("S256");
  const fake = (async () => new Response(JSON.stringify({ id_token: idToken(claims(nonce)) }), { status: 200 })) as unknown as typeof fetch;
  return finishGoogleSignIn(new URLSearchParams({ code: "c", state: opts.stateOverride ?? state }), cookie, fake);
}

const good = (sub: string) => (nonce: string) => ({
  iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 600,
  nonce, sub, email: `${sub}@gmail.com`, email_verified: true, name: "Test User",
});

describe("Google sign-in", () => {
  it("accepts a valid Google identity and creates one account per Google user", async () => {
    const sub = `g${Date.now()}`;
    const r = await googleCallback(good(sub));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const a = await signInWithGoogle(r.identity, "vitest");
    const b = await signInWithGoogle(r.identity, "vitest");
    expect(b.userId).toBe(a.userId);
    expect(a.isNewUser).toBe(true);
    const u = await resolveSession(a.sessionToken);
    expect(u?.phone).toBeNull();
    expect(u?.email).toBe(`${sub}@gmail.com`);
    const m = await withTx({ system: true }, (tx) => one<{ method: string }>(tx, "select method from auth_sessions where user_id = $1 limit 1", [a.userId]));
    expect(m?.method).toBe("google");
  });

  it("rejects a forged state, wrong audience, wrong issuer, wrong nonce, expired or unverified email", async () => {
    const sub = `bad${Date.now()}`;
    expect(await googleCallback(good(sub), { stateOverride: "attacker" })).toMatchObject({ ok: false, reason: "state" });
    expect(await googleCallback((n) => ({ ...good(sub)(n), aud: "someone-else" }))).toMatchObject({ ok: false, reason: "audience" });
    expect(await googleCallback((n) => ({ ...good(sub)(n), iss: "https://evil.example" }))).toMatchObject({ ok: false, reason: "issuer" });
    expect(await googleCallback((n) => ({ ...good(sub)(n), nonce: n + "x" }))).toMatchObject({ ok: false, reason: "nonce" });
    expect(await googleCallback((n) => ({ ...good(sub)(n), exp: 1000 }))).toMatchObject({ ok: false, reason: "expired" });
    expect(await googleCallback((n) => ({ ...good(sub)(n), email_verified: false }))).toMatchObject({ ok: false, reason: "email_unverified" });
    expect(await finishGoogleSignIn(new URLSearchParams({ code: "c", state: "s" }), "tampered.cookie")).toMatchObject({ ok: false });
  });

  it("a Google account can add a mobile number by SMS code, but not one that belongs to another account", async () => {
    const r = await googleCallback(good(`link${Date.now()}`));
    if (!r.ok) throw new Error(r.reason);
    const g = await signInWithGoogle(r.identity, "vitest");
    const phone = uniquePhone();
    const c = await requestOtp(phone, null);
    if (!c.ok) throw new Error("otp");
    const linked = await verifyOtp(c.challengeId, c.devCode!, "vitest", g.userId);
    expect(linked).toMatchObject({ ok: true, userId: g.userId, sessionToken: null });
    expect((await resolveSession(g.sessionToken))?.phone).toBe(`+91${phone}`);

    const other = await signUp();
    const r2 = await googleCallback(good(`link2${Date.now()}`));
    if (!r2.ok) throw new Error(r2.reason);
    const g2 = await signInWithGoogle(r2.identity, "vitest");
    const c2 = await requestOtp(other.phone.replace("+91", ""), null);
    if (!c2.ok) throw new Error("otp");
    expect(await verifyOtp(c2.challengeId, c2.devCode!, "vitest", g2.userId)).toMatchObject({ ok: false, error: "phone_in_use" });
  });
});

describe("admin numbers", () => {
  it("only numbers in ADMIN_PHONES become super administrators, and only after a verified code", async () => {
    const adminPhone = uniquePhone();
    process.env.ADMIN_PHONES = `7000000000, ${adminPhone}`;
    const c = await requestOtp(adminPhone, null);
    if (!c.ok) throw new Error("otp");
    expect(await verifyOtp(c.challengeId, "000000" === c.devCode ? "111111" : "000000", "vitest")).toMatchObject({ ok: false });
    const before = await withTx({ system: true }, (tx) => one<{ n: number }>(tx, "select count(*)::int as n from user_roles ur join profiles p on p.id = ur.user_id where p.phone = $1", [`+91${adminPhone}`]));
    expect(before?.n ?? 0).toBe(0);
    const ok = await verifyOtp(c.challengeId, c.devCode!, "vitest");
    if (!ok.ok) throw new Error(ok.error);
    expect((await resolveSession(ok.sessionToken))?.roles).toContain("super_admin");

    const normal = await signUp();
    const s = await resolveSession(normal.token);
    expect(s?.roles).not.toContain("super_admin");
  });
});

describe("sign-in counts", () => {
  it("shows totals to admins and operations, refuses other roles", async () => {
    await signUp();
    const ops = await staff("operations_manager");
    const u = await userActivity(ops);
    expect(u.total).toBeGreaterThan(0);
    expect(u.today).toBeGreaterThan(0);
    expect(u.signInsMobile).toBeGreaterThan(0);
    expect(u.daily).toHaveLength(14);
    const support = await staff("support_agent");
    await expect(userActivity(support)).rejects.toThrow();
  });
});

describe("Google sign-in setup", () => {
  it("stays hidden until APP_SECRET is also configured", async () => {
    const { googleEnabled } = await import("@/server/auth/google");
    const secret = process.env.APP_SECRET;
    expect(googleEnabled()).toBe(true);
    delete process.env.APP_SECRET;
    expect(googleEnabled()).toBe(false);
    process.env.APP_SECRET = secret;
  });
});
