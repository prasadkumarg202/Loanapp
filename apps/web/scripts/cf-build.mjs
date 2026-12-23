/**
 * Cloudflare build. OpenNext copies Next.js .env files into the Worker, and
 * .env.local (local database password, OTP_DEV_ECHO=true) would win over
 * .env.production. Hide it for the duration of the build, then put it back.
 */
import { spawnSync } from "node:child_process";
import { existsSync, renameSync } from "node:fs";

const local = ".env.local";
const hidden = ".env.local.cf-build-hidden";
if (existsSync(hidden)) {
  console.error(`${hidden} exists: a previous build was interrupted. Rename it back to ${local} first.`);
  process.exit(1);
}
const hid = existsSync(local);
if (hid) renameSync(local, hidden);
let status = 1;
try {
  const r = spawnSync("opennextjs-cloudflare", ["build", ...process.argv.slice(2)], { stdio: "inherit", shell: true });
  status = r.status ?? 1;
} finally {
  if (hid) renameSync(hidden, local);
}
process.exit(status);
