import "server-only";

/**
 * CSRF defence for route handlers (server actions have Next's own check).
 * Prefers Fetch Metadata: browsers set Sec-Fetch-Site themselves and page
 * scripts can't forge it. Falls back to comparing Origin with Host for
 * clients that don't send Fetch Metadata.
 */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || origin === "null" || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const noStore = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
