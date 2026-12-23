import pg from "pg";

export type StatusSource = "customer" | "platform" | "staff" | "lender";

/**
 * Request context applied to every transaction. Postgres RLS policies read
 * these via app.current_user_id(), app.is_system() and app.status_source.
 */
export interface DbContext {
  userId?: string | null;
  /** Trusted server-side jobs only (OTP, sessions, webhooks, notifications). */
  system?: boolean;
  statusSource?: StatusSource;
}

export type Tx = pg.PoolClient;

// Return numeric columns as JS numbers (amounts fit well within 2^53 paise).
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
// Keep DATE columns as 'YYYY-MM-DD' strings to avoid timezone drift.
pg.types.setTypeParser(1082, (v) => v);

const globalForPool = globalThis as unknown as { __loanappPool?: pg.Pool };

/**
 * Cloudflare Workers can't share a socket between requests, so there each
 * transaction gets its own single-use pool. The connection string comes from
 * the HYPERDRIVE binding when one is configured, else from DATABASE_URL.
 * The bindings are read from the context @opennextjs/cloudflare publishes on
 * globalThis, so this package doesn't depend on the adapter.
 */
const isWorkers = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
const ephemeralPools = new WeakSet<pg.Pool>();

function workersConnectionString(): string | undefined {
  const cf = (globalThis as Record<symbol, { env?: { HYPERDRIVE?: { connectionString?: string } } } | undefined>)[
    Symbol.for("__cloudflare-context__")
  ];
  return cf?.env?.HYPERDRIVE?.connectionString ?? process.env.DATABASE_URL;
}

export function getPool(): pg.Pool {
  if (isWorkers) {
    const url = workersConnectionString();
    if (!url) throw new Error("No database configured: add a HYPERDRIVE binding or a DATABASE_URL secret.");
    const pool = new pg.Pool({ connectionString: url, max: 1, maxUses: 1, statement_timeout: 15_000 });
    ephemeralPools.add(pool);
    return pool;
  }
  if (!globalForPool.__loanappPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
    globalForPool.__loanappPool = new pg.Pool({
      connectionString: url,
      max: Number(process.env.DATABASE_POOL_MAX ?? 10),
      idleTimeoutMillis: 30_000,
      statement_timeout: 15_000,
    });
  }
  return globalForPool.__loanappPool;
}

export async function closePool(): Promise<void> {
  await globalForPool.__loanappPool?.end();
  globalForPool.__loanappPool = undefined;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Run `fn` in a transaction with RLS context set. Rolls back on any error. */
export async function withTx<T>(ctx: DbContext, fn: (tx: Tx) => Promise<T>, pool: pg.Pool = getPool()): Promise<T> {
  if (ctx.userId && !UUID_RE.test(ctx.userId)) throw new Error("Invalid user id in DB context");
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `select set_config('app.user_id', $1, true),
              set_config('app.system', $2, true),
              set_config('app.status_source', $3, true)`,
      [ctx.userId ?? "", ctx.system ? "on" : "", ctx.statusSource ?? ""],
    );
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    throw err;
  } finally {
    client.release();
    if (ephemeralPools.has(pool)) await pool.end().catch(() => undefined);
  }
}

export async function many<T>(tx: Tx, sql: string, params: unknown[] = []): Promise<T[]> {
  const res = await tx.query(sql, params);
  return res.rows as T[];
}

export async function one<T>(tx: Tx, sql: string, params: unknown[] = []): Promise<T | null> {
  const res = await tx.query(sql, params);
  return (res.rows[0] as T | undefined) ?? null;
}

/** Postgres error codes we map to user-facing outcomes. */
export const PgCodes = {
  uniqueViolation: "23505",
  checkViolation: "23514",
  rlsViolation: "42501",
  foreignKeyViolation: "23503",
} as const;

export function pgCode(err: unknown): string | undefined {
  return typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : undefined;
}
