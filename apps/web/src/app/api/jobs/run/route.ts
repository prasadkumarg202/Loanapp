import { safeEqual } from "@/server/crypto";
import { env } from "@/server/env";
import { noStore } from "@/server/http";
import { runAllJobs } from "@/server/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Runs the background jobs (notification retries, draft reminders, retention
 * purge). Called by the Cloudflare Cron Trigger in worker.ts, never by browsers.
 * Disabled unless JOBS_SECRET is set.
 */
export async function POST(req: Request) {
  const secret = env().JOBS_SECRET;
  if (!secret) return new Response("Not found", { status: 404, headers: noStore });
  const auth = req.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${secret}`)) return new Response("Unauthorised", { status: 401, headers: noStore });
  const result = await runAllJobs();
  return Response.json(result, { headers: noStore });
}
