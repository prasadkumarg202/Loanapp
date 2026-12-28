import "server-only";
import { one, withTx, type Tx } from "@/server/db";
import { hmac, randomToken, safeEqual, sha256, sixDigitCode } from "../crypto";
import { isDevEcho } from "../env";
import { notify } from "../notifications/service";
import { audit } from "../audit";

export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_PHONE_15MIN = 3;
export const OTP_MAX_PER_IP_HOUR = 10;
export const SESSION_TTL_DAYS = 7;

export function normalizeIndianMobile(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, "").replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

export type RequestOtpResult =
  | { ok: true; challengeId: string; devCode?: string }
  | { ok: false; error: "invalid_phone" | "rate_limited" };

export async function requestOtp(rawPhone: string, ipHash: string | null): Promise<RequestOtpResult> {
  const phone = normalizeIndianMobile(rawPhone);
  if (!phone) return { ok: false, error: "invalid_phone" };
  const code = sixDigitCode();

  const challengeId = await withTx({ system: true }, async (tx) => {
    const counts = await one<{ phone_count: number; ip_count: number }>(
      tx,
      `select
         (select count(*)::int from auth_otp_challenges where phone = $1 and created_at > now() - interval '15 minutes') as phone_count,
         (select count(*)::int from auth_otp_challenges where $2::text is not null and ip_hash = $2 and created_at > now() - interval '1 hour') as ip_count`,
      [phone, ipHash],
    );
    if ((counts?.phone_count ?? 0) >= OTP_MAX_PER_PHONE_15MIN || (counts?.ip_count ?? 0) >= OTP_MAX_PER_IP_HOUR) return null;
    const row = await one<{ id: string }>(
      tx,
      `insert into auth_otp_challenges (phone, code_hash, expires_at, ip_hash)
       values ($1, $2, now() + make_interval(mins => $3), $4) returning id`,
      [phone, hmac("otp", `${phone}:${code}`), OTP_TTL_MINUTES, ipHash],
    );
    return row!.id;
  });
  if (!challengeId) return { ok: false, error: "rate_limited" };

  await notify("otp", { code }, { userId: null, phone, dedupeKey: `otp:${challengeId}` });
  return { ok: true, challengeId, ...(isDevEcho() ? { devCode: code } : {}) };
}

/**
 * Mobile numbers that become super administrators when they sign in with a
 * verified OTP (ADMIN_PHONES, comma-separated 10-digit numbers). Proving the
 * number by OTP is what grants the role; removing a number from the list stops
 * it being granted again, and the role can then be revoked in the admin panel.
 */
export function configuredAdminPhones(): Set<string> {
  return new Set(
    (process.env.ADMIN_PHONES ?? "")
      .split(",")
      .map((s) => normalizeIndianMobile(s.trim()))
      .filter((x): x is string => !!x),
  );
}

async function grantConfiguredAdmin(tx: Tx, userId: string, phone: string | null) {
  if (!phone || !configuredAdminPhones().has(phone)) return;
  const r = await tx.query("insert into user_roles (user_id, role) values ($1, 'super_admin') on conflict (user_id, role) do nothing", [userId]);
  if (r.rowCount) await audit(tx, { actorUserId: userId, action: "auth.admin_granted_by_config", entityType: "profile", entityId: userId, metadata: { role: "super_admin" } });
}

async function createSession(tx: Tx, userId: string, userAgent: string | null, method: "otp" | "google"): Promise<string> {
  const sessionToken = randomToken(32);
  await tx.query(
    `insert into auth_sessions (user_id, token_hash, expires_at, user_agent, method)
     values ($1, $2, now() + make_interval(days => $3), $4, $5)`,
    [userId, sha256(sessionToken), SESSION_TTL_DAYS, userAgent?.slice(0, 200) ?? null, method],
  );
  return sessionToken;
}

export type VerifyOtpResult =
  | { ok: true; userId: string; sessionToken: string | null; isNewUser: boolean }
  | { ok: false; error: "invalid_code" | "expired" | "too_many_attempts" | "phone_in_use" };

/**
 * Verify an OTP. With `linkUserId` (a signed-in Google account with no mobile
 * number yet), the verified number is added to that account instead of
 * signing in to a separate one.
 */
export async function verifyOtp(challengeId: string, code: string, userAgent: string | null, linkUserId?: string | null): Promise<VerifyOtpResult> {
  if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code)) return { ok: false, error: "invalid_code" };

  return withTx({ system: true }, async (tx) => {
    const ch = await one<{ id: string; phone: string; code_hash: string; attempts: number; expired: boolean; consumed_at: Date | null }>(
      tx,
      `select id, phone, code_hash, attempts, expires_at < now() as expired, consumed_at
       from auth_otp_challenges where id = $1 for update`,
      [challengeId],
    );
    if (!ch || ch.consumed_at) return { ok: false, error: "invalid_code" } as const;
    if (ch.expired) return { ok: false, error: "expired" } as const;
    if (ch.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, error: "too_many_attempts" } as const;

    await tx.query("update auth_otp_challenges set attempts = attempts + 1 where id = $1", [ch.id]);
    if (!safeEqual(ch.code_hash, hmac("otp", `${ch.phone}:${code}`))) {
      return { ok: false, error: ch.attempts + 1 >= OTP_MAX_ATTEMPTS ? "too_many_attempts" : "invalid_code" } as const;
    }
    await tx.query("update auth_otp_challenges set consumed_at = now() where id = $1", [ch.id]);

    const existing = await one<{ id: string; deleted_at: Date | null }>(tx, "select id, deleted_at from profiles where phone = $1", [ch.phone]);
    if (linkUserId) {
      if (existing && existing.id !== linkUserId) return { ok: false, error: "phone_in_use" } as const;
      await tx.query("update profiles set phone = $2 where id = $1 and phone is null", [linkUserId, ch.phone]);
      await grantConfiguredAdmin(tx, linkUserId, ch.phone);
      await audit(tx, { actorUserId: linkUserId, action: "auth.phone_linked", entityType: "profile", entityId: linkUserId });
      return { ok: true, userId: linkUserId, sessionToken: null, isNewUser: false } as const;
    }
    let userId: string;
    let isNewUser = false;
    if (existing && !existing.deleted_at) {
      userId = existing.id;
    } else if (existing?.deleted_at) {
      // A deleted account's phone number starts fresh: reactivate with empty profile.
      await tx.query("update profiles set deleted_at = null, full_name = null, email = null where id = $1", [existing.id]);
      userId = existing.id;
      isNewUser = true;
    } else {
      const created = await one<{ id: string }>(tx, "insert into profiles (phone) values ($1) returning id", [ch.phone]);
      userId = created!.id;
      isNewUser = true;
      await tx.query("insert into notification_preferences (user_id) values ($1) on conflict do nothing", [userId]);
    }

    const sessionToken = await createSession(tx, userId, userAgent, "otp");
    await grantConfiguredAdmin(tx, userId, ch.phone);
    await audit(tx, { actorUserId: userId, action: "auth.login", entityType: "profile", entityId: userId, metadata: { isNewUser, method: "otp" } });
    return { ok: true, userId, sessionToken, isNewUser } as const;
  });
}

export interface SessionUser {
  id: string;
  /** Null for Google accounts that haven't added a mobile number yet. */
  phone: string | null;
  fullName: string | null;
  email: string | null;
  preferredLanguage: string;
  roles: string[];
  sessionId: string;
}

/** Resolve a raw session token to a user. Slides expiry forward on use. */
export async function resolveSession(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token || token.length < 20) return null;
  return withTx({ system: true }, async (tx) => {
    const row = await one<SessionUser>(
      tx,
      `select p.id, p.phone, p.full_name as "fullName", p.email::text as email, p.preferred_language as "preferredLanguage",
              coalesce((select array_agg(role) from user_roles where user_id = p.id), '{}') as roles,
              s.id as "sessionId"
       from auth_sessions s join profiles p on p.id = s.user_id
       where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and p.deleted_at is null`,
      [sha256(token)],
    );
    if (row) {
      await tx.query(
        `update auth_sessions set last_seen_at = now(), expires_at = greatest(expires_at, now() + make_interval(days => $2))
         where id = $1 and last_seen_at < now() - interval '5 minutes'`,
        [row.sessionId, SESSION_TTL_DAYS],
      );
    }
    return row;
  });
}

export type GoogleIdentity = { sub: string; email: string; emailVerified: boolean; name: string | null };

/** Sign in (or sign up) with a Google identity already verified by the callback route. */
export async function signInWithGoogle(g: GoogleIdentity, userAgent: string | null): Promise<{ userId: string; sessionToken: string; isNewUser: boolean }> {
  return withTx({ system: true }, async (tx) => {
    const existing = await one<{ id: string; deleted_at: Date | null; phone: string | null }>(tx, "select id, deleted_at, phone from profiles where google_sub = $1", [g.sub]);
    let userId: string;
    let isNewUser = false;
    const email = g.emailVerified ? g.email.slice(0, 254) : null;
    if (existing && !existing.deleted_at) {
      userId = existing.id;
    } else if (existing?.deleted_at) {
      await tx.query("update profiles set deleted_at = null, full_name = $2, email = $3 where id = $1", [existing.id, g.name?.slice(0, 120) ?? null, email]);
      userId = existing.id;
      isNewUser = true;
    } else {
      const created = await one<{ id: string }>(tx, "insert into profiles (google_sub, email, full_name) values ($1, $2, $3) returning id", [g.sub, email, g.name?.slice(0, 120) ?? null]);
      userId = created!.id;
      isNewUser = true;
      await tx.query("insert into notification_preferences (user_id) values ($1) on conflict do nothing", [userId]);
    }
    const sessionToken = await createSession(tx, userId, userAgent, "google");
    await grantConfiguredAdmin(tx, userId, existing?.phone ?? null);
    await audit(tx, { actorUserId: userId, action: "auth.login", entityType: "profile", entityId: userId, metadata: { isNewUser, method: "google" } });
    return { userId, sessionToken, isNewUser };
  });
}

export async function revokeSession(token: string): Promise<void> {
  await withTx({ system: true }, (tx) =>
    tx.query("update auth_sessions set revoked_at = now() where token_hash = $1 and revoked_at is null", [sha256(token)]),
  );
}

export async function revokeAllSessions(userId: string): Promise<void> {
  await withTx({ system: true }, (tx) =>
    tx.query("update auth_sessions set revoked_at = now() where user_id = $1 and revoked_at is null", [userId]),
  );
}
