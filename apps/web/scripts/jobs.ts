/**
 * Background jobs. Run on a schedule (e.g. every 15 minutes via cron, a
 * Cloudflare Cron Trigger calling a protected endpoint, or a worker):
 *   pnpm --filter @loanapp/web jobs
 */
import { loadEnvFiles } from "./load-env";
loadEnvFiles();
const { runAllJobs } = await import("../src/server/jobs");
const { closePool } = await import("@loanapp/db");
console.log(JSON.stringify(await runAllJobs(), null, 2));
await closePool();
