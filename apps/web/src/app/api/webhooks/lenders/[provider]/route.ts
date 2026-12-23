import { NextResponse } from "next/server";
import { processLenderWebhook } from "@/server/lenders/service";

export const runtime = "nodejs";

/**
 * Lender status webhooks. The body is read raw so the signature is verified
 * over exactly the bytes the lender signed. No session or CSRF check: the
 * HMAC signature and timestamp window are the authentication.
 */
export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!/^[a-z0-9_-]{2,40}$/.test(provider)) return NextResponse.json({ ok: false }, { status: 404 });
  const raw = await req.text();
  if (raw.length > 64 * 1024) return NextResponse.json({ ok: false, error: "payload too large" }, { status: 413 });
  const out = await processLenderWebhook(provider, raw, req.headers);
  return NextResponse.json(out.body, { status: out.status });
}
