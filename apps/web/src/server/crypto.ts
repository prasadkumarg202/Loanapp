import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "./env";

export const sha256 = (v: string | Buffer) => createHash("sha256").update(v).digest("hex");

export function hmac(purpose: string, value: string): string {
  return createHmac("sha256", env().APP_SECRET).update(`${purpose}:${value}`).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sixDigitCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** One-way, keyed hash so IPs can be rate-limited without being stored. */
export const hashIp = (ip: string | null) => (ip ? hmac("ip", ip).slice(0, 24) : null);

/** Compact signed token: base64url(json).signature, with expiry. */
export function signToken(purpose: string, payload: Record<string, unknown>, ttlSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString("base64url");
  return `${body}.${hmac(purpose, body)}`;
}

export function verifyToken<T extends Record<string, unknown>>(
  purpose: string,
  token: string,
): { ok: true; payload: T } | { ok: false; reason: "malformed" | "bad_signature" | "expired" } {
  const [body, sig] = token.split(".");
  if (!body || !sig) return { ok: false, reason: "malformed" };
  if (!safeEqual(sig, hmac(purpose, body))) return { ok: false, reason: "bad_signature" };
  let payload: T & { exp?: number };
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) return { ok: false, reason: "expired" };
  return { ok: true, payload };
}
