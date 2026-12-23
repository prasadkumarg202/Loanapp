import { NextResponse } from "next/server";
import { recordReferral } from "@/server/customer/service";

/** Partner referral links: /r/<code>?to=/home-loans&utm_source=… */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const url = new URL(req.url);
  const to = url.searchParams.get("to") ?? "/";
  const dest = to.startsWith("/") && !to.startsWith("//") ? to : "/";
  const res = NextResponse.redirect(new URL(dest, url.origin));
  if (/^[A-Za-z0-9_-]{2,40}$/.test(code)) {
    try {
      const id = await recordReferral({
        code,
        source: url.searchParams.get("utm_source") ?? undefined,
        medium: url.searchParams.get("utm_medium") ?? undefined,
        campaign: url.searchParams.get("utm_campaign") ?? undefined,
        path: dest,
      });
      // First touch wins: keep an existing attribution cookie.
      if (!req.headers.get("cookie")?.includes("la_ref=")) {
        res.cookies.set("la_ref", id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 90 * 24 * 3600, path: "/" });
      }
    } catch {
      /* attribution must never block navigation */
    }
  }
  return res;
}
