import "server-only";
import { LenderError } from "./types";

/** Simple in-process token bucket per adapter. For multi-instance deploys, back this with Redis/KV. */
const buckets = new Map<string, { tokens: number; updated: number }>();

export function takeToken(key: string, perMinute: number): boolean {
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: perMinute, updated: now };
  b.tokens = Math.min(perMinute, b.tokens + ((now - b.updated) / 60_000) * perMinute);
  b.updated = now;
  if (b.tokens < 1) {
    buckets.set(key, b);
    return false;
  }
  b.tokens -= 1;
  buckets.set(key, b);
  return true;
}

export interface PolicyOptions {
  adapterKey: string;
  timeoutMs?: number;
  /** Retries only happen for calls that are idempotent or carry an idempotency key. */
  idempotent: boolean;
  maxAttempts?: number;
  ratePerMinute?: number;
  log?: (event: { attempt: number; ok: boolean; error?: string; ms: number }) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, rej) => {
        t = setTimeout(() => rej(new LenderError(`Timed out after ${ms}ms`, "timeout", true)), ms);
      }),
    ]);
  } finally {
    clearTimeout(t);
  }
}

export async function callWithPolicy<T>(fn: () => Promise<T>, o: PolicyOptions): Promise<T> {
  if (!takeToken(o.adapterKey, o.ratePerMinute ?? 60)) throw new LenderError("Local rate limit reached", "rate_limited", true);
  const attempts = o.idempotent ? (o.maxAttempts ?? 3) : 1;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const started = Date.now();
    try {
      const out = await withTimeout(fn(), o.timeoutMs ?? 10_000);
      o.log?.({ attempt, ok: true, ms: Date.now() - started });
      return out;
    } catch (err) {
      lastErr = err;
      const retryable = err instanceof LenderError ? err.retryable : true;
      o.log?.({ attempt, ok: false, error: (err as Error).message, ms: Date.now() - started });
      if (!retryable || attempt === attempts) break;
      await sleep(Math.min(2000, 200 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 100));
    }
  }
  if (lastErr instanceof LenderError) throw lastErr;
  throw new LenderError((lastErr as Error)?.message ?? "Unknown lender error", "unknown", false);
}
