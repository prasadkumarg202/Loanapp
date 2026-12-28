import Link from "next/link";
import { ScoreBadge } from "@/components/admin/seo/SeoParts";
import { Badge, Notice, Panel, Stat } from "@/components/ui";
import { SEO_PAGE_DEFAULTS } from "@/content/seo-pages";
import { brand } from "@/lib/brand";
import { requireStaff } from "@/server/auth/session";
import { scoreLanding, scorePage } from "@/server/seo/scoring";
import { adminSeoOverview } from "@/server/seo/service";

export default async function SeoPagesPage() {
  const actor = await requireStaff(["super_admin", "seo_manager"]);
  const { settings, pages, landings, keywords } = await adminSeoOverview(actor);
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const rows = SEO_PAGE_DEFAULTS.map((d) => ({ d, o: byPath.get(d.path), score: scorePage(d, byPath.get(d.path)).score }));
  const landingScores = landings.map((l) => scoreLanding(l).score);
  const all = [...rows.map((r) => r.score), ...landingScores];
  const avg = all.length ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : 0;
  const groups = [...new Set(rows.map((r) => r.d.group))];
  const liveSite = brand.siteUrl.startsWith("https://") && !brand.siteUrl.includes("localhost");

  return (
    <div className="space-y-6">
      {!liveSite && (
        <Notice tone="warn" title="Site address not set">
          NEXT_PUBLIC_SITE_URL is {brand.siteUrl}. Set it to your live https:// address so the sitemap, canonical links and indexing use the right domain.
        </Notice>
      )}
      {!settings.google_verification && (
        <Notice tone="info" title="Connect Google Search Console">
          Google indexes sites it can verify. Add your verification code under <Link href="/admin/seo/settings">Site settings</Link>, then submit <code>{brand.siteUrl}/sitemap.xml</code> in Search Console.
        </Notice>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Average SEO score" value={`${avg}/100`} sub={`${all.length} indexable pages`} />
        <Stat label="Pages with a focus keyword" value={`${rows.filter((r) => r.o?.focus_keyword).length + landings.length}`} sub={`of ${all.length}`} />
        <Stat label="Keyword landing pages" value={`${landings.filter((l) => l.published).length} live`} sub={`${landings.filter((l) => !l.published).length} drafts`} />
        <Stat label="Tracked keywords" value={`${keywords.length}`} sub={`${keywords.filter((k) => !k.target_path).length} not yet assigned`} />
      </div>

      {groups.map((g) => (
        <section key={g} className="space-y-2">
          <h2 className="text-xl">{g}</h2>
          <Panel className="overflow-x-auto">
            <table className="data-table min-w-[760px]">
              <thead><tr><th>Page</th><th>Title in Google</th><th>Focus keyword</th><th>Score</th><th></th></tr></thead>
              <tbody>
                {rows.filter((r) => r.d.group === g).map(({ d, o, score }) => (
                  <tr key={d.path}>
                    <td><span className="font-semibold">{d.label}</span><span className="block text-xs text-muted">{d.path}</span></td>
                    <td className="max-w-[340px]">{o?.title || d.title}{o?.title ? <Badge tone="info" className="ml-2">custom</Badge> : null}</td>
                    <td>{o?.focus_keyword || <span className="text-muted">—</span>}</td>
                    <td><ScoreBadge score={score} />{o?.noindex && <Badge tone="warn" className="ml-1">noindex</Badge>}</td>
                    <td><Link href={`/admin/seo/edit?path=${encodeURIComponent(d.path)}`}>Edit SEO</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </section>
      ))}

      {landings.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xl">Keyword landing pages</h2>
          <Panel className="overflow-x-auto">
            <table className="data-table min-w-[760px]">
              <thead><tr><th>Page</th><th>Focus keyword</th><th>Status</th><th>Score</th><th></th></tr></thead>
              <tbody>
                {landings.map((l, i) => (
                  <tr key={l.id}>
                    <td><span className="font-semibold">{l.heading}</span><span className="block text-xs text-muted">/{l.slug}</span></td>
                    <td>{l.focus_keyword}</td>
                    <td><Badge tone={l.published ? "success" : "neutral"}>{l.published ? "Live" : "Draft"}</Badge></td>
                    <td><ScoreBadge score={landingScores[i] ?? 0} /></td>
                    <td><Link href={`/admin/seo/landing/${l.id}`}>Edit</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </section>
      )}
    </div>
  );
}
