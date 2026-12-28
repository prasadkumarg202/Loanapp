/**
 * Builds a self-contained SQL script that creates LoanApp's tables on a
 * single-role host (e.g. AapStack) from its SQL editor — no connection
 * string or password needed on this machine.
 *
 *   DB_SCHEMA=project_loanapp pnpm --filter @loanapp/db bundle > setup.sql
 *   (add CATALOGUE_SQL=path/to/catalogue.sql to append demo lender data)
 */
import { existsSync, readFileSync } from "node:fs";
import { dbOptionsFromEnv, listMigrations, renderMigration } from "../migrator";

const opts = dbOptionsFromEnv({ ...process.env, DB_MODE: "single-role" });
const out: string[] = [];
out.push(`-- LoanApp database setup for schema "${opts.schema}" (single-role host).`);
out.push(`-- Generated ${new Date().toISOString()}. Safe to run once on an empty schema; re-running fails on existing objects.`);
out.push("begin;");
out.push(`set local search_path = ${opts.schema}, public;`);
out.push("set local loanapp.single_role = 'on';");
out.push("create table if not exists schema_migrations (filename text primary key, checksum text not null, applied_at timestamptz not null default now());");
for (const m of listMigrations()) {
  out.push(`\n-- ===== ${m.file} =====`);
  out.push(renderMigration(m.sql, opts));
  out.push(`insert into schema_migrations (filename, checksum) values ('${m.file}', '${m.checksum}');`);
}
const cat = process.env.CATALOGUE_SQL;
if (cat && existsSync(cat)) {
  out.push("\n-- ===== Illustrative lender catalogue (fictional; unpublish or replace in Operations > Lenders) =====");
  out.push("select set_config('app.system', 'on', true);");
  out.push(readFileSync(cat, "utf8"));
}
out.push("commit;");
process.stdout.write(out.join("\n") + "\n");
