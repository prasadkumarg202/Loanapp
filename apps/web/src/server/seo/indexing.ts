import "server-only";
import { randomBytes } from "node:crypto";
import { many, one, withTx, type Tx } from "@/server/db";
import { SEO_PAGE_DEFAULTS } from "@/content/seo-pages";
import { brand } from "@/lib/brand";

/**
 * Automatic IndexNow notifications.
 *
 * Changes queue URLs (in the same transaction as the change). The background
 * job sends everything due in ONE request (IndexNow takes up to 10,000 URLs per
 * POST). On 429 "too many requests" the queue waits and retries by itself with
 * growing delays; pages accepted in the last 24 hours aren't resent by
 * "send all", because repeat submissions are a common cause of 429.
 */

export type IndexReason = "added" | "updated" | "removed" | "resubmit";

const MAX_BATCH = 10_000;
const RESEND_AFTER_HOURS = 24;
const ENDPOINT = "https://api.indexnow.org/indexnow";

export const siteIsLive = (siteUrl: string = brand.siteUrl) => {
  try {
    const u = new URL(siteUrl);
    return u.protocol === "https:" && u.hostname !== "localhost" && !u.hostname.endsWith(".localhost");
  } catch {
    return false;
  }
};

export function absoluteUrl(path: string): string {
  return new URL(path, brand.siteUrl.endsWith("/") ? brand.siteUrl : `${brand.siteUrl}/`).toString();
}

/** Queue paths for search engines, inside the caller's transaction. Never throws into the caller's change. */
export async function queueIndex(tx: Tx, paths: string[], reason: IndexReason): Promise<void> {
  const urls = [...new Set(paths.filter((p) => /^\/[a-z0-9/_-]*$/.test(p)).map(absoluteUrl))];
  if (!urls.length) return;
  await tx.query("savepoint queue_index");
  try {
    await tx.query(
      `insert into seo_index_queue (url, reason) select unnest($1::text[]), $2
       on conflict (url) do update set reason = excluded.reason, queued_at = now()`,
      [urls, reason],
    );
    await tx.query("release savepoint queue_index");
  } catch (e) {
    // e.g. table missing before migration 0009: the content change still goes through.
    await tx.query("rollback to savepoint queue_index");
    console.error("seo: could not queue URLs for indexing:", (e as Error).message);
  }
}

/** Every indexable path (same rules as the sitemap). */
export async function allIndexablePaths(tx: Tx): Promise<string[]> {
  const hidden = new Set((await many<{ path: string }>(tx, "select path from seo_pages where noindex")).map((r) => r.path));
  const landings = await many<{ slug: string }>(tx, "select slug from seo_landing_pages where published");
  return [...SEO_PAGE_DEFAULTS.map((p) => p.path), ...landings.map((l) => `/${l.slug}`)].filter((p) => !hidden.has(p));
}

/** "Send all pages": queue every indexable page not accepted in the last 24 hours. */
export async function queueAllPages(tx: Tx): Promise<{ queued: number; skippedRecent: number }> {
  const paths = await allIndexablePaths(tx);
  const urls = paths.map(absoluteUrl);
  const recent = new Set(
    (await many<{ url: string }>(tx, `select url from seo_index_sent where url = any($1::text[]) and sent_at > now() - make_interval(hours => $2)`, [urls, RESEND_AFTER_HOURS])).map((r) => r.url),
  );
  const toQueue = paths.filter((p) => !recent.has(absoluteUrl(p)));
  await queueIndex(tx, toQueue, "resubmit");
  return { queued: toQueue.length, skippedRecent: recent.size };
}

export interface QueueStatus {
  pending: number;
  due: number;
  nextAttemptAt: string | null;
  lastStatus: number | null;
  lastError: string | null;
  backingOff: boolean;
}

export async function queueStatus(tx: Tx): Promise<QueueStatus> {
  const r = await one<{ pending: number; due: number; next: string | null; last_status: number | null; last_error: string | null; backing_off: boolean }>(
    tx,
    `select count(*)::int as pending,
            count(*) filter (where next_attempt_at <= now())::int as due,
            min(next_attempt_at) filter (where next_attempt_at > now()) as next,
            (array_agg(last_status order by next_attempt_at desc) filter (where last_status is not null))[1] as last_status,
            (array_agg(last_error order by next_attempt_at desc) filter (where last_error is not null))[1] as last_error,
            bool_or(attempts > 0 and next_attempt_at > now()) as backing_off
     from seo_index_queue`,
  );
  return { pending: r?.pending ?? 0, due: r?.due ?? 0, nextAttemptAt: r?.next ?? null, lastStatus: r?.last_status ?? null, lastError: r?.last_error ?? null, backingOff: !!r?.backing_off };
}

function backoffMinutes(attempts: number, retryAfterSeconds: number | null): number {
  if (retryAfterSeconds && retryAfterSeconds > 0) return Math.min(Math.ceil(retryAfterSeconds / 60), 24 * 60);
  return Math.min(15 * 2 ** attempts, 12 * 60); // 15m, 30m, 1h, 2h, 4h, 8h, then 12h
}

function retryAfter(h: Headers): number | null {
  const v = h.get("retry-after");
  if (!v) return null;
  const n = Number(v);
  if (Number.isFinite(n)) return n;
  const d = Date.parse(v);
  return Number.isFinite(d) ? Math.max(0, (d - Date.now()) / 1000) : null;
}

export type ProcessResult =
  | { state: "nothing_due" }
  | { state: "site_not_live" }
  | { state: "sent"; count: number }
  | { state: "rate_limited"; count: number; retryAt: string }
  | { state: "rejected"; count: number; status: number; message: string }
  | { state: "network_error"; count: number; message: string };

/** Send everything that's due, in one request. Runs from the 15-minute job, and right after "send" buttons. */
export async function processIndexQueue(opts: { fetchImpl?: typeof fetch; siteUrl?: string } = {}): Promise<ProcessResult> {
  const siteUrl = opts.siteUrl ?? brand.siteUrl;
  const fetchImpl = opts.fetchImpl ?? fetch;
  if (!siteIsLive(siteUrl) || (!opts.siteUrl && process.env.SITE_NOINDEX === "true")) return { state: "site_not_live" };
  const { urls, key, attempts } = await withTx({ system: true }, async (tx) => {
    let key = (await one<{ indexnow_key: string | null }>(tx, "select indexnow_key from seo_settings where id = 1"))?.indexnow_key ?? null;
    const due = await many<{ url: string; attempts: number }>(
      tx,
      "select url, attempts from seo_index_queue where next_attempt_at <= now() order by queued_at limit $1",
      [MAX_BATCH],
    );
    if (due.length && !key) {
      key = randomBytes(16).toString("hex");
      await tx.query("update seo_settings set indexnow_key = $1 where id = 1", [key]);
    }
    return { urls: due.map((d) => d.url), key, attempts: Math.max(0, ...due.map((d) => d.attempts)) };
  });
  if (!urls.length || !key) return { state: "nothing_due" };

  const host = new URL(siteUrl).host;
  let status = 0;
  let wait: number | null = null;
  let errText = "";
  try {
    const res = await fetchImpl(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation: new URL("/indexnow-key.txt", siteUrl).toString(), urlList: urls }),
    });
    status = res.status;
    wait = retryAfter(res.headers);
    if (status !== 200 && status !== 202) errText = (await res.text().catch(() => "")).slice(0, 300);
  } catch (e) {
    errText = (e as Error).message;
  }

  return withTx({ system: true }, async (tx) => {
    const log = (s: string, message: string) =>
      tx.query("insert into seo_index_requests (url, engine, status, http_status, message) values ($1, 'indexnow', $2, $3, $4)", [
        urls.length === 1 ? urls[0] : `${urls.length} pages`,
        s,
        status || null,
        message,
      ]);
    if (status === 200 || status === 202) {
      await tx.query("delete from seo_index_queue where url = any($1::text[])", [urls]);
      await tx.query(
        `insert into seo_index_sent (url) select unnest($1::text[]) on conflict (url) do update set sent_at = now()`,
        [urls],
      );
      await log("submitted", status === 202 ? `Accepted ${urls.length}; key being verified.` : `Accepted ${urls.length}.`);
      return { state: "sent" as const, count: urls.length };
    }
    if (status === 429 || status === 0 || status >= 500) {
      const minutes = status === 0 ? 15 : backoffMinutes(attempts, wait);
      const r = await one<{ at: string }>(
        tx,
        `update seo_index_queue set attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => $2),
           last_status = $3, last_error = $4 where url = any($1::text[]) returning next_attempt_at as at`,
        [urls, minutes, status || null, status === 429 ? "Too many requests" : errText || `HTTP ${status}`],
      );
      const at = r?.at ?? new Date(Date.now() + minutes * 60_000).toISOString();
      await log("failed", status === 429 ? `Rate limited (429). Will retry automatically in ${minutes} minutes.` : `Not reachable (${errText || status}). Will retry in ${minutes} minutes.`);
      return status === 429
        ? { state: "rate_limited" as const, count: urls.length, retryAt: at }
        : { state: "network_error" as const, count: urls.length, message: errText || `HTTP ${status}` };
    }
    // 400 / 403 / 422: a setup problem (key file unreachable, wrong host). Retry in 6 hours in case it was fixed.
    const message =
      status === 403
        ? "Key not accepted: check that /indexnow-key.txt opens on the live site."
        : status === 422
          ? "URLs don't match this site's host or the key."
          : `IndexNow answered HTTP ${status}${errText ? `: ${errText}` : ""}.`;
    await tx.query(
      `update seo_index_queue set attempts = attempts + 1, next_attempt_at = now() + interval '6 hours', last_status = $2, last_error = $3 where url = any($1::text[])`,
      [urls, status, message],
    );
    await log("failed", message);
    return { state: "rejected" as const, count: urls.length, status, message };
  });
}

export function describeResult(r: ProcessResult, queued?: { queued: number; skippedRecent: number }): { ok: boolean; message: string } {
  const skipped = queued?.skippedRecent ? ` ${queued.skippedRecent} page${queued.skippedRecent === 1 ? "" : "s"} sent in the last 24 hours were skipped (resending unchanged pages can trigger rate limits).` : "";
  const when = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  switch (r.state) {
    case "sent":
      return { ok: true, message: `Sent ${r.count} page${r.count === 1 ? "" : "s"} to Bing, Yandex and other IndexNow engines.${skipped}` };
    case "rate_limited":
      return { ok: true, message: `Search engines are busy (429 too many requests). ${r.count} page${r.count === 1 ? " is" : "s are"} queued and will be resent automatically around ${when(r.retryAt)}. No need to click again.${skipped}` };
    case "network_error":
      return { ok: true, message: `Couldn't reach IndexNow (${r.message}). ${r.count} page${r.count === 1 ? " is" : "s are"} queued and will be retried automatically.` };
    case "rejected":
      return { ok: false, message: r.message };
    case "site_not_live":
      return { ok: false, message: process.env.SITE_NOINDEX === "true" ? "This is a preview deployment (SITE_NOINDEX), so nothing is sent to search engines. Pages stay queued for the live site." : "Set NEXT_PUBLIC_SITE_URL to your live https:// address first. Pages are queued and will be sent once the site is live." };
    case "nothing_due":
      return queued && queued.queued === 0
        ? { ok: true, message: `Nothing to send: every page was sent in the last 24 hours.${skipped}` }
        : { ok: true, message: "Queued. They’ll go out with the next automatic retry; see “Next retry” below." };
  }
}
