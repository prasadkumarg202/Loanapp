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

const globalForPool = globalThis as unknown as {
  __loanappPool?: pg.Pool;
  __loanappConnectionString?: () => string | undefined;
};

/**
 * Lets the host supply the connection string at request time (on Cloudflare,
 * from the Hyperdrive binding). Falls back to DATABASE_URL.
 */
export function setConnectionStringResolver(fn: () => string | undefined): void {
  globalForPool.__loanappConnectionString = fn;
}

function connectionString(): string {
  const url = globalForPool.__loanappConnectionString?.() ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (or no Hyperdrive binding). Copy .env.example to .env and fill it in.");
  return url;
}

/**
 * Serverless runtimes such as Cloudflare Workers can't reuse a socket across
 * requests, so there each transaction gets its own short-lived client.
 * Hyperdrive pools the real database connections behind it.
 */
const perTransactionClient = () => process.env.DB_CONNECTION_MODE === "per-transaction";

export function getPool(): pg.Pool {
  if (!globalForPool.__loanappPool) {
    globalForPool.__loanappPool = new pg.Pool({
      connectionString: connectionString(),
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
const SCHEMA_RE = /^[a-z_][a-z0-9_]{0,62}$/;

function searchPath(): string {
  const schema = process.env.DB_SCHEMA || "public";
  if (!SCHEMA_RE.test(schema)) throw new Error("DB_SCHEMA is not a safe identifier");
  return schema === "public" ? "public" : `${schema}, public`;
}

/** Run `fn` in a transaction with RLS context set. Rolls back on any error. */
export async function withTx<T>(ctx: DbContext, fn: (tx: Tx) => Promise<T>, pool?: pg.Pool): Promise<T> {
  if (ctx.userId && !UUID_RE.test(ctx.userId)) throw new Error("Invalid user id in DB context");
  let client: pg.PoolClient;
  let release: () => Promise<void>;
  if (!pool && perTransactionClient()) {
    const c = new pg.Client({ connectionString: connectionString(), statement_timeout: 15_000 });
    // On Workers the socket's read loop rejects with "This socket has been
    // closed" after end(); without a listener that surfaces as an unhandled
    // rejection. Query errors still reach callers through their promises.
    let ended = false;
    c.on("error", (e) => {
      if (!ended) console.error("db client error:", e.message);
    });
    await c.connect();
    const stream = (c as unknown as { connection?: { stream?: { on?: (ev: string, fn: (e: Error) => void) => void } } }).connection?.stream;
    stream?.on?.("error", () => undefined);
    client = c as unknown as pg.PoolClient;
    release = () => {
      ended = true;
      return c.end().catch(() => undefined);
    };
  } else {
    const pc = await (pool ?? getPool()).connect();
    client = pc;
    release = async () => pc.release();
  }
  try {
    await client.query("begin");
    await client.query(
      `select set_config('search_path', $4, true),
              set_config('app.user_id', $1, true),
              set_config('app.system', $2, true),
              set_config('app.status_source', $3, true)`,
      [ctx.userId ?? "", ctx.system ? "on" : "", ctx.statusSource ?? "", searchPath()],
    );
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    throw err;
  } finally {
    await release();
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
