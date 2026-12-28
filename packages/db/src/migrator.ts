import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

export const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;

/**
 * standard:    an owner role runs migrations; the app logs in as a separate,
 *              non-owner role (APP_DB_ROLE) so RLS always applies. Tables in
 *              `public`, helper functions in schema `app`.
 * single-role: hosts such as AapStack give one role confined to one schema
 *              (DB_SCHEMA). Everything lives in that schema, RLS is FORCED on
 *              the owner, and no roles, schemas or extensions are created.
 */
export interface DbOptions {
  mode: "standard" | "single-role";
  appRole: string;
  schema: string;
}

export function dbOptionsFromEnv(env: Record<string, string | undefined> = process.env): DbOptions {
  const mode = env.DB_MODE === "single-role" ? "single-role" : "standard";
  const appRole = env.APP_DB_ROLE ?? "loanapp_app";
  const schema = env.DB_SCHEMA ?? (mode === "single-role" ? "" : "public");
  if (!IDENT.test(appRole)) throw new Error(`APP_DB_ROLE "${appRole}" is not a safe identifier`);
  if (!IDENT.test(schema)) throw new Error("DB_SCHEMA must be set to the project's schema name when DB_MODE=single-role");
  return { mode, appRole, schema };
}

/** Turn a migration file into SQL for the target host. */
export function renderMigration(sql: string, o: DbOptions): string {
  if (o.mode === "standard") {
    return sql.replaceAll("{{APP_ROLE}}", o.appRole).replaceAll("{{DATA_SCHEMA}}", "public");
  }
  return sql
    .split("\n")
    .filter((line) => !line.includes("{{APP_ROLE}}"))
    .filter((line) => !/^\s*create\s+(schema|extension)\s+if\s+not\s+exists\b/i.test(line))
    .join("\n")
    .replaceAll("{{DATA_SCHEMA}}", o.schema)
    .replace(/set search_path = public, pg_temp/g, `set search_path = ${o.schema}, pg_temp`)
    .replace(/\bapp\.(?=[a-z_]+\s*\()/g, `${o.schema}.`)
    .replace(/\bcitext\b/g, "text");
}

/** Session settings every migration and seed run needs on the target host. */
export function sessionSetup(o: DbOptions): string {
  return o.mode === "single-role"
    ? `set search_path = ${o.schema}, public; set loanapp.single_role = 'on';`
    : "set search_path = public;";
}

export function listMigrations(): { file: string; sql: string; checksum: string }[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{4}_.+\.sql$/.test(f))
    .sort()
    .map((file) => {
      const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
      return { file, sql, checksum: createHash("sha256").update(sql).digest("hex") };
    });
}

export async function migrate(ownerUrl: string, log: (m: string) => void = console.log, opts: DbOptions = dbOptionsFromEnv()): Promise<string[]> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query(sessionSetup(opts));
    await client.query(`create table if not exists schema_migrations (
      filename text primary key, checksum text not null, applied_at timestamptz not null default now())`);
    const done = new Map(
      (await client.query<{ filename: string; checksum: string }>("select filename, checksum from schema_migrations")).rows.map(
        (r) => [r.filename, r.checksum],
      ),
    );
    for (const { file, sql, checksum } of listMigrations()) {
      const prior = done.get(file);
      if (prior) {
        if (prior !== checksum) throw new Error(`Migration ${file} was edited after being applied. Add a new migration instead.`);
        continue;
      }
      await client.query("begin");
      try {
        await client.query(renderMigration(sql, opts));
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
export async function resetDatabase(ownerUrl: string, opts: DbOptions = dbOptionsFromEnv()): Promise<void> {
  const host = new URL(ownerUrl).hostname;
  if (process.env.NODE_ENV === "production" || /prod/i.test(new URL(ownerUrl).pathname) || !["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("Refusing to reset a database that isn't on localhost");
  }
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    if (opts.mode === "single-role") {
      // Drop the schema's contents without dropping the schema (the role may not be allowed to create schemas).
      await client.query(`do $$ declare r record; begin
        for r in select 'drop table if exists ' || quote_ident(tablename) || ' cascade' as s from pg_tables where schemaname = '${opts.schema}' loop execute r.s; end loop;
        for r in select 'drop function if exists ' || p.oid::regprocedure || ' cascade' as s from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = '${opts.schema}' loop execute r.s; end loop;
        for r in select 'drop sequence if exists ' || quote_ident(sequencename) || ' cascade' as s from pg_sequences where schemaname = '${opts.schema}' loop execute r.s; end loop;
      end $$`);
      return;
    }
    await client.query("drop schema if exists app cascade; drop schema public cascade; create schema public;");
  } finally {
    await client.end();
  }
}
