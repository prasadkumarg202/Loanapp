import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { hashIp } from "../crypto";
import { resolveSession, SESSION_TTL_DAYS, type SessionUser } from "./otp";
import type { StaffRole } from "@/lib/domain";

export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-la_session" : "la_session";

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 3600,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export const getSessionToken = async () => (await cookies()).get(SESSION_COOKIE)?.value ?? null;

/** Per-request memoised current user (null if signed out). */
export const currentUser = cache(async (): Promise<SessionUser | null> => resolveSession(await getSessionToken()));

export async function requireUser(next = "/account"): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

/**
 * Applying needs a verified mobile number (lenders use it). Google accounts
 * without one are sent to verify a number first, then come back.
 */
export async function requireUserWithPhone(next: string): Promise<SessionUser & { phone: string }> {
  const user = await requireUser(next);
  if (!user.phone) redirect(`/login?addPhone=1&next=${encodeURIComponent(next)}`);
  return user as SessionUser & { phone: string };
}

export async function requireStaff(allowed?: StaffRole[]): Promise<SessionUser> {
  const user = await requireUser("/admin");
  const ok = allowed ? user.roles.some((r) => allowed.includes(r as StaffRole)) : user.roles.length > 0;
  if (!ok) redirect("/admin/forbidden");
  return user;
}

export async function clientIpHash(): Promise<string | null> {
  const h = await headers();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  return hashIp(ip);
}

export async function userAgent(): Promise<string | null> {
  return (await headers()).get("user-agent");
}
