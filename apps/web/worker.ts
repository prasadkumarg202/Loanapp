/**
 * Cloudflare Worker entry: the OpenNext-generated fetch handler, plus a Cron
 * Trigger that runs the background jobs through the protected
 * POST /api/jobs/run route, in-process (no public request involved).
 */
// @ts-expect-error `.open-next/worker.js` is generated at build time
import { default as handler } from "./.open-next/worker.js";

interface Env {
  JOBS_SECRET?: string;
  [key: string]: unknown;
}

interface Ctx {
  waitUntil(p: Promise<unknown>): void;
  passThroughOnException(): void;
}

export default {
  fetch: handler.fetch,

  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    if (!env.JOBS_SECRET) {
      console.warn("jobs: JOBS_SECRET is not set; skipping scheduled run");
      return;
    }
    const req = new Request("https://jobs.internal/api/jobs/run", {
      method: "POST",
      headers: { authorization: `Bearer ${env.JOBS_SECRET}` },
    });
    const res: Response = await handler.fetch(req, env, ctx);
    const body = await res.text();
    if (!res.ok) throw new Error(`jobs: HTTP ${res.status} ${body.slice(0, 300)}`);
    console.log(`jobs: ${body}`);
  },
};
