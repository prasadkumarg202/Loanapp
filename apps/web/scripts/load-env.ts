import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function loadEnvFiles(): void {
  for (const dir of [process.cwd(), join(process.cwd(), "../..")]) {
    for (const name of [".env.local", ".env"]) {
      const f = join(dir, name);
      if (!existsSync(f)) continue;
      for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
      }
    }
  }
}
