#!/usr/bin/env node
/**
 * Cloudflare build wrapper.
 *
 * `opennextjs-cloudflare build` copies the values of every .env, .env.local,
 * .env.production... file (app and monorepo root) into
 * .open-next/cloudflare/next-env.mjs, and the deployed Worker falls back to
 * them for any variable not set in Cloudflare. That would ship local database
 * passwords, APP_SECRET and OTP_DEV_ECHO=true to production.
 *
 * This wrapper builds, then empties that file and fails if any value remains.
 * Production configuration comes only from wrangler.jsonc `vars` and
 * `wrangler secret put`.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const appDir = new URL("..", import.meta.url).pathname;
const bin = join(appDir, "node_modules", ".bin", "opennextjs-cloudflare");

execFileSync(bin, ["build"], { cwd: appDir, stdio: "inherit", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } });

const envFile = join(appDir, ".open-next", "cloudflare", "next-env.mjs");
writeFileSync(
  envFile,
  "// Emptied by scripts/cf-build.mjs: production config comes from wrangler vars and secrets only.\n" +
    "export const production = {};\nexport const development = {};\nexport const test = {};\n",
);

const after = readFileSync(envFile, "utf8");
if (/=\s*\{\s*"/.test(after)) {
  console.error("cf-build: .env values are still present in next-env.mjs; refusing to continue.");
  process.exit(1);
}
console.log("cf-build: local .env values removed from the Worker bundle.");
