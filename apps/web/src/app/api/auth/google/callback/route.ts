import { NextResponse } from "next/server";
import { GOOGLE_STATE_COOKIE, finishGoogleSignIn, googleEnabled } from "@/server/auth/google";
import { signInWithGoogle } from "@/server/auth/otp";
import { SESSION_COOKIE } from "@/server/auth/session";
import { SESSION_TTL_DAYS } from "@/server/auth/otp";
import { noStore } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Google sends the visitor back here; on success they're signed in and sent on. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const fail = (reason: string) => {
    const res = NextResponse.redirect(new URL(`/login?google=${encodeURIComponent(reason)}`, req.url), { headers: noStore });
    res.cookies.delete({ name: GOOGLE_STATE_COOKIE, path: "/api/auth/google" });
    return res;
  };
  if (!googleEnabled()) return fail("off");
  const cookie = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${GOOGLE_STATE_COOKIE}=`))?.slice(GOOGLE_STATE_COOKIE.length + 1);
  const result = await finishGoogleSignIn(url.searchParams, cookie ? decodeURIComponent(cookie) : undefined);
  if (!result.ok) return fail(result.reason);
  let session: Awaited<ReturnType<typeof signInWithGoogle>>;
  try {
    session = await signInWithGoogle(result.identity, req.headers.get("user-agent"));
  } catch (e) {
    // e.g. the database isn't reachable: tell the visitor plainly instead of a server error.
    console.error("google sign-in could not save the account:", (e as Error).message);
    return fail("unavailable");
  }
  const res = NextResponse.redirect(new URL(result.next, req.url), { headers: noStore });
  res.cookies.delete({ name: GOOGLE_STATE_COOKIE, path: "/api/auth/google" });
  res.cookies.set(SESSION_COOKIE, session.sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 3600,
  });
  return res;
}
