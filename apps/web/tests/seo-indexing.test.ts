import { describe, expect, it } from "vitest";
import { many, one, withTx } from "@loanapp/db";
import { setProductPublished } from "@/server/admin/service";
import type { SessionUser } from "@/server/auth/otp";
import { absoluteUrl, processIndexQueue, queueAllPages } from "@/server/seo/indexing";
import { deleteLanding, saveLanding } from "@/server/seo/service";
import { owner, signUp, staff } from "./helpers";

const asUser = (a: { id: string; roles: string[]; phone: string }): SessionUser => ({ ...a, fullName: null, email: null, preferredLanguage: "en", sessionId: "t" });
const LIVE = "https://www.example-loans.in";
const landing = (slug: string, published: boolean) => ({
  slug, focusKeyword: `kw ${slug}`, title: `Landing ${slug}`, description: "A landing page description that is long enough.",
  heading: `Heading ${slug}`, intro: "", body: "", faqs: [], ctaLabel: null, ctaHref: null, published,
});
const queued = (url: string) => owner((c) => c.query("select * from seo_index_queue where url = $1", [url]).then((r) => r.rows[0] ?? null));

/** Fake IndexNow endpoint: records requests and answers with the given status. */
function fakeIndexNow(status: number, headers: Record<string, string> = {}) {
  const calls: { urlList: string[]; host: string }[] = [];
  const impl = (async (_url: string, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)));
    return new Response(status === 200 ? "" : "nope", { status, headers });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("automatic search-engine notifications", () => {
  it("publishing, renaming, unpublishing and deleting landing pages queue the right URLs", async () => {
    const seo = asUser(await staff("seo_manager"));
    const slug = `auto-index-${Date.now().toString(36)}`;
    const id = await saveLanding(seo, null, landing(slug, false));
    expect(await queued(absoluteUrl(`/${slug}`))).toBeNull(); // drafts are never sent
    await saveLanding(seo, id, landing(slug, true));
    expect((await queued(absoluteUrl(`/${slug}`)))?.reason).toBe("added");
    await saveLanding(seo, id, landing(`${slug}-v2`, true));
    expect((await queued(absoluteUrl(`/${slug}`)))?.reason).toBe("removed");
    expect((await queued(absoluteUrl(`/${slug}-v2`)))?.reason).toBe("updated");
    await deleteLanding(seo, id);
    expect((await queued(absoluteUrl(`/${slug}-v2`)))?.reason).toBe("removed");
  });

  it("lender catalogue changes queue the comparison and rates pages", async () => {
    const pm = asUser(await staff("partner_manager"));
    const p = await withTx({ system: true }, (tx) => one<{ id: string; is_published: boolean }>(tx, "select id, is_published from lender_products limit 1"));
    await owner((c) => c.query("delete from seo_index_queue where url = $1", [absoluteUrl("/compare-home-loans")]));
    await setProductPublished(pm, p!.id, p!.is_published);
    expect(await queued(absoluteUrl("/compare-home-loans"))).not.toBeNull();
  });

  it("customers can't touch the queue", async () => {
    await owner((c) => c.query("insert into seo_index_queue (url, reason) values ('https://x.in/visible-to-staff', 'added') on conflict do nothing"));
    const customer = await signUp();
    const rows = await withTx({ userId: customer.id }, (tx) => many(tx, "select * from seo_index_queue"));
    expect(rows).toHaveLength(0);
    await expect(withTx({ userId: customer.id }, (tx) => tx.query("insert into seo_index_queue (url, reason) values ('https://x.in/b', 'added')"))).rejects.toMatchObject({ code: "42501" });
    await owner((c) => c.query("delete from seo_index_queue where url = 'https://x.in/visible-to-staff'"));
    await expect(withTx({}, (tx) => tx.query("insert into seo_index_queue (url, reason) values ('https://x.in/a', 'added')"))).rejects.toMatchObject({ code: "42501" });
  });

  it("a 429 keeps pages queued and retries later by itself; a later success clears them; 'send all' skips recently sent pages", async () => {
    await owner(async (c) => {
      await c.query("delete from seo_index_queue");
      await c.query("delete from seo_index_sent");
    });
    const seo = asUser(await staff("seo_manager"));
    const first = await withTx({ userId: seo.id }, (tx) => queueAllPages(tx));
    expect(first.queued).toBeGreaterThan(30);
    const mine = await withTx({ userId: seo.id }, async (tx) => (await many<{ url: string }>(tx, "select url from seo_index_queue")).map((r) => r.url));

    const busy = fakeIndexNow(429, { "retry-after": "1800" });
    const r1 = await processIndexQueue({ fetchImpl: busy.impl, siteUrl: LIVE });
    expect(r1.state).toBe("rate_limited");
    expect(busy.calls).toHaveLength(1); // one batched request, not one per page
    // Other test files may queue pages concurrently, so check this run's pages are all in the one batch.
    expect(busy.calls[0]!.urlList).toEqual(expect.arrayContaining(mine));
    expect(busy.calls[0]!.host).toBe("www.example-loans.in");
    const waiting = await owner((c) => c.query("select attempts, next_attempt_at > now() + interval '25 minutes' as later from seo_index_queue where url = any($1::text[])", [mine]).then((r) => r.rows));
    expect(waiting).toHaveLength(mine.length);
    expect(waiting.every((w) => w.attempts === 1 && w.later)).toBe(true);

    // Clicking again straight away doesn't hammer the API.
    const again = fakeIndexNow(200);
    await processIndexQueue({ fetchImpl: again.impl, siteUrl: LIVE });
    expect(again.calls.flatMap((c) => c.urlList).filter((u) => mine.includes(u))).toHaveLength(0);

    // When the wait is over, the job sends them and clears the queue.
    await owner((c) => c.query("update seo_index_queue set next_attempt_at = now() - interval '1 minute'"));
    const ok = fakeIndexNow(200);
    const r2 = await processIndexQueue({ fetchImpl: ok.impl, siteUrl: LIVE });
    expect(r2.state).toBe("sent");
    expect(await owner((c) => c.query("select count(*)::int as n from seo_index_queue where url = any($1::text[])", [mine]).then((r) => r.rows[0].n))).toBe(0);

    // Sending all again within 24 hours sends nothing.
    const second = await withTx({ userId: seo.id }, (tx) => queueAllPages(tx));
    expect(second).toMatchObject({ queued: 0 });
    expect(second.skippedRecent).toBeGreaterThanOrEqual(first.queued);
  });

  it("a rejected key (403) is reported and retried in 6 hours; nothing is sent while the site address isn't live", async () => {
    await owner((c) => c.query("insert into seo_index_queue (url, reason) values ($1, 'updated') on conflict (url) do update set next_attempt_at = now()", [absoluteUrl("/emi-calculator")]));
    const notLive = fakeIndexNow(200);
    expect((await processIndexQueue({ fetchImpl: notLive.impl, siteUrl: "http://localhost:3000" })).state).toBe("site_not_live");
    expect(notLive.calls).toHaveLength(0);
    const bad = fakeIndexNow(403);
    const r = await processIndexQueue({ fetchImpl: bad.impl, siteUrl: LIVE });
    expect(r).toMatchObject({ state: "rejected", status: 403 });
    const row = await queued(absoluteUrl("/emi-calculator"));
    expect(row.last_status).toBe(403);
    expect(new Date(row.next_attempt_at).getTime()).toBeGreaterThan(Date.now() + 5.5 * 3600_000);
    await owner((c) => c.query("delete from seo_index_queue"));
  });
});
