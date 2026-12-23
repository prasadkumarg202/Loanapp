import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

export const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

function appRole(): string {
  const role = process.env.APP_DB_ROLE ?? "loanapp_app";
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(role)) throw new Error(`APP_DB_ROLE "${role}" is not a safe identifier`);
  return role;
}

export async function migrate(ownerUrl: string, log: (m: string) => void = console.log): Promise<string[]> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query(`create table if not exists schema_migrations (
      filename text primary key, checksum text not null, applied_at timestamptz not null default now())`);
    const done = new Map(
      (await client.query<{ filename: string; checksum: string }>("select filename, checksum from schema_migrations")).rows.map(
        (r) => [r.filename, r.checksum],
      ),
    );
    const files = readdirSync(MIGRATIONS_DIR).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
    const role = appRole();
    for (const file of files) {
      const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const prior = done.get(file);
      if (prior) {
        if (prior !== checksum) throw new Error(`Migration ${file} was edited after being applied. Add a new migration instead.`);
        continue;
      }
      await client.query("begin");
      try {
        await client.query(sql.replaceAll("{{APP_ROLE}}", role));
        await client.query("insert into schema_migrations (filename, checksum) values ($1, $2)", [file, checksum]);
        await client.query("commit");
        applied.push(file);
        log(`applied ${file}`);
      } catch (err) {
        await client.query("rollback");
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }
    if (!applied.length) log("database is up to date");
    return applied;
  } finally {
    await client.end();
  }
}

/** Drop everything. Refuses to run against anything that looks like production. */
export async function resetDatabase(ownerUrl: string): Promise<void> {
  if (process.env.NODE_ENV === "production" || /prod/i.test(new URL(ownerUrl).pathname)) {
    throw new Error("Refusing to reset a production database");
  }
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query("drop schema if exists app cascade; drop schema public cascade; create schema public;");
  } finally {
    await client.end();
  }
}
