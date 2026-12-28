import Link from "next/link";
import { indexNowAction } from "@/app/actions/seo";
import { SeoForm } from "@/components/admin/seo/SeoParts";
import { Badge, Field, Notice, Panel, Select } from "@/components/ui";
import { SEO_PAGE_DEFAULTS } from "@/content/seo-pages";
import { brand } from "@/lib/brand";
import { requireStaff } from "@/server/auth/session";
import { adminSeoOverview } from "@/server/seo/service";

export const metadata = { title: "Indexing" };

export default async function IndexingPage() {
  const actor = await requireStaff(["super_admin", "seo_manager"]);
  const { settings, landings, requests, queue, pages } = await adminSeoOverview(actor);
  const hidden = new Set(pages.filter((p) => p.noindex).map((p) => p.path));
  const property = brand.siteUrl.endsWith("/") ? brand.siteUrl : `${brand.siteUrl}/`;
  const live = landings.filter((l) => l.published && !hidden.has(`/${l.slug}`));
  const indexable = SEO_PAGE_DEFAULTS.filter((p) => !hidden.has(p.path)).length + live.length;
  return (
    <div className="space-y-6">
      <Notice tone="info" title="How indexing works">
        No website can force Google to index a page. Google finds pages through your sitemap and links, then decides what to index. The fastest reliable route is a verified Search Console property with the sitemap submitted, plus “Request indexing” for important new pages. Bing, Yandex and others accept instant submissions through IndexNow.
      </Notice>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl">Google</h2>
            <Badge tone={settings.google_verification ? "success" : "warn"}>{settings.google_verification ? "Verification code set" : "Not verified yet"}</Badge>
          </div>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>Open <a className="underline" href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">Google Search Console</a> and add a <strong>URL prefix</strong> property for <code>{property}</code>.</li>
            <li>Choose the <strong>HTML tag</strong> method, copy the tag, and paste it in <Link className="underline" href="/admin/seo/settings">Site settings</Link>. Then click Verify in Search Console.</li>
            <li>In Search Console → Sitemaps, submit <code>{brand.siteUrl}/sitemap.xml</code>. It updates by itself whenever you change pages here.</li>
            <li>For a new or changed page, use <strong>Request indexing in Google</strong> on that page’s SEO screen. It opens Search Console’s URL Inspection for that exact address.</li>
          </ol>
          <p className="text-sm"><a href={`${brand.siteUrl}/sitemap.xml`} target="_blank" rel="noopener">View sitemap</a> · <a href={`${brand.siteUrl}/robots.txt`} target="_blank" rel="noopener">View robots.txt</a></p>
        </Panel>

        <Panel className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl">Bing, Yandex and others (IndexNow)</h2>
            <Badge tone={queue.backingOff ? "warn" : settings.indexnow_key ? "success" : "neutral"}>
              {queue.backingOff ? "Waiting to retry" : settings.indexnow_key ? "Automatic" : "Starts on first change"}
            </Badge>
          </div>
          <p className="text-sm text-muted">
            New, changed and removed pages are sent automatically when you publish, edit or delete them here, and when lender products or rates change. Everything waiting is sent together in one request at most every 15 minutes. If search engines answer “too many requests” (429), the queue waits and retries by itself.
          </p>
          <dl className="grid grid-cols-2 gap-2 rounded-md border border-line p-3 text-sm">
            <dt className="text-muted">Waiting in queue</dt><dd className="num font-semibold">{queue.pending}</dd>
            {queue.nextAttemptAt && (<><dt className="text-muted">Next retry</dt><dd className="num">{new Date(queue.nextAttemptAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</dd></>)}
            {queue.lastError && (<><dt className="text-muted">Last answer</dt><dd>{queue.lastStatus ? `HTTP ${queue.lastStatus}: ` : ""}{queue.lastError}</dd></>)}
          </dl>
          {settings.indexnow_key && (
            <p className="text-sm text-muted">Key published at <a className="underline" href={`${brand.siteUrl}/indexnow-key.txt`} target="_blank" rel="noopener">{brand.siteUrl}/indexnow-key.txt</a>.</p>
          )}
          <SeoForm action={indexNowAction} submitLabel="Send all pages to search engines">
            <input type="hidden" name="scope" value="all" />
            <p className="text-sm">Use after a launch or a big update. Sends every page in the sitemap ({indexable}) except those already sent in the last 24 hours, because resending unchanged pages is what usually triggers “too many requests”.</p>
          </SeoForm>
          <SeoForm action={indexNowAction} submitLabel="Send this page" variant="outline">
            <input type="hidden" name="scope" value="one" />
            <Field label="Page" htmlFor="path">
              <Select id="path" name="path">
                {SEO_PAGE_DEFAULTS.map((p) => <option key={p.path} value={p.path}>{p.label} ({p.path})</option>)}
                {live.map((l) => <option key={l.id} value={`/${l.slug}`}>{l.heading} (/{l.slug})</option>)}
              </Select>
            </Field>
          </SeoForm>
        </Panel>
      </div>

      <section className="space-y-2">
        <h2 className="text-xl">Recent submissions</h2>
        {requests.length === 0 ? (
          <p className="text-sm text-muted">Nothing submitted yet.</p>
        ) : (
          <Panel className="overflow-x-auto">
            <table className="data-table min-w-[760px]">
              <thead><tr><th>When</th><th>URL</th><th>Where</th><th>Result</th></tr></thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="num whitespace-nowrap text-sm">{new Date(r.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</td>
                    <td className="max-w-[360px] truncate text-sm">{r.url}</td>
                    <td>{r.engine === "indexnow" ? "IndexNow" : "Google Search Console"}</td>
                    <td><Badge tone={r.status === "failed" ? (r.http_status === 429 || !r.http_status ? "warn" : "danger") : r.status === "submitted" ? "success" : "info"}>{r.status === "failed" && (r.http_status === 429 || !r.http_status) ? "will retry" : r.status}</Badge>{r.message && <span className="block text-xs text-muted">{r.message}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}
      </section>
    </div>
  );
}
