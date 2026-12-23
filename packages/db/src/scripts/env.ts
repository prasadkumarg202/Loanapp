import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Minimal .env loader for CLI scripts (Next.js loads env itself). */
export function loadEnv(): void {
  for (const dir of [process.cwd(), join(process.cwd(), ".."), join(process.cwd(), "../..")]) {
    for (const name of [".env.local", ".env"]) {
      const file = join(dir, name);
      if (!existsSync(file)) continue;
      for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
      }
    }
  }
}

export function ownerUrl(): string {
  loadEnv();
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error("DATABASE_OWNER_URL is not set (the migration/owner connection).");
  return url;
}
