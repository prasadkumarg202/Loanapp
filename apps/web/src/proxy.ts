import { NextResponse, type NextRequest } from "next/server";

/**
 * Passes the request path to server layouts (they can't read it otherwise), so
 * the public layout can render the SEO section and structured data for that URL.
 * Any client-sent x-pathname is overwritten.
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-pathname", request.nextUrl.pathname);
  const res = NextResponse.next({ request: { headers } });
  // Preview deployments (e.g. *.workers.dev) must not be indexed.
  if (process.env.SITE_NOINDEX === "true") res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml|woff2?)$).*)"],
};
