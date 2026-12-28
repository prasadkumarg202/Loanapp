import { NextResponse } from "next/server";
import { GOOGLE_STATE_COOKIE, googleEnabled, startGoogleSignIn } from "@/server/auth/google";
import { noStore } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeNext(v: string | null): string {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/account";
}

/** Sends the visitor to Google's account chooser. */
export async function GET(req: Request) {
  if (!googleEnabled()) return NextResponse.redirect(new URL("/login?google=off", req.url), { headers: noStore });
  let started: ReturnType<typeof startGoogleSignIn>;
  try {
    started = startGoogleSignIn(safeNext(new URL(req.url).searchParams.get("next")));
  } catch (e) {
    console.error("google sign-in start failed:", (e as Error).message);
    return NextResponse.redirect(new URL("/login?google=unavailable", req.url), { headers: noStore });
  }
  const { url, cookie } = started;
  const res = NextResponse.redirect(url, { headers: noStore });
  res.cookies.set(GOOGLE_STATE_COOKIE, cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // must survive the top-level redirect back from Google
    path: "/api/auth/google",
    maxAge: 600,
  });
  return res;
}
