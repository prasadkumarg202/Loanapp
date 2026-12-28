import "server-only";
import { createHash } from "node:crypto";
import { randomToken, signToken, verifyToken } from "../crypto";
import { brand } from "@/lib/brand";
import type { GoogleIdentity } from "./otp";

/**
 * "Sign in with Google" (OpenID Connect, authorization code flow with PKCE).
 * Enabled when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set. The ID token
 * comes straight from Google's token endpoint over TLS, which OpenID Connect
 * Core 3.1.3.7 allows in place of checking its signature; issuer, audience,
 * expiry, nonce and email verification are still checked.
 */
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
export const GOOGLE_STATE_COOKIE = "la_google_oauth";
const STATE_TTL_SECONDS = 600;

/** Needs the Google client and the app's own signing secret (APP_SECRET, 32+ characters). */
export const googleEnabled = () =>
  !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && (process.env.APP_SECRET?.length ?? 0) >= 32);

export const googleRedirectUri = () => new URL("/api/auth/google/callback", brand.siteUrl.endsWith("/") ? brand.siteUrl : `${brand.siteUrl}/`).toString();

const b64url = (buf: Buffer) => buf.toString("base64url");

/** Builds Google's consent URL plus the signed, short-lived cookie that binds the callback to this browser. */
export function startGoogleSignIn(next: string): { url: string; cookie: string } {
  const state = randomToken(24);
  const nonce = randomToken(24);
  const verifier = randomToken(48);
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  const cookie = signToken("google-oauth", { state, nonce, verifier, next }, STATE_TTL_SECONDS);
  return { url: `${AUTH_URL}?${params}`, cookie };
}

export type GoogleCallbackResult = { ok: true; identity: GoogleIdentity; next: string } | { ok: false; reason: string };

export async function finishGoogleSignIn(
  params: URLSearchParams,
  cookie: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleCallbackResult> {
  if (params.get("error")) return { ok: false, reason: "cancelled" };
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || !cookie) return { ok: false, reason: "missing" };
  const v = verifyToken<{ state: string; nonce: string; verifier: string; next: string }>("google-oauth", cookie);
  if (!v.ok || v.payload.state !== state) return { ok: false, reason: "state" };

  let tokens: { id_token?: string };
  try {
    const res = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: googleRedirectUri(),
        grant_type: "authorization_code",
        code_verifier: v.payload.verifier,
      }),
    });
    if (!res.ok) return { ok: false, reason: `token_${res.status}` };
    tokens = await res.json();
  } catch {
    return { ok: false, reason: "network" };
  }
  const parts = tokens.id_token?.split(".");
  if (!parts || parts.length !== 3) return { ok: false, reason: "id_token" };
  let c: { iss?: string; aud?: string | string[]; exp?: number; nonce?: string; sub?: string; email?: string; email_verified?: boolean | string; name?: string };
  try {
    c = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "id_token" };
  }
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!c.iss || !ISSUERS.has(c.iss)) return { ok: false, reason: "issuer" };
  if (!aud.includes(process.env.GOOGLE_CLIENT_ID)) return { ok: false, reason: "audience" };
  if (!c.exp || c.exp * 1000 < Date.now()) return { ok: false, reason: "expired" };
  if (c.nonce !== v.payload.nonce) return { ok: false, reason: "nonce" };
  if (!c.sub || !c.email) return { ok: false, reason: "claims" };
  const emailVerified = c.email_verified === true || c.email_verified === "true";
  if (!emailVerified) return { ok: false, reason: "email_unverified" };
  return { ok: true, identity: { sub: c.sub, email: c.email, emailVerified, name: c.name ?? null }, next: v.payload.next };
}
