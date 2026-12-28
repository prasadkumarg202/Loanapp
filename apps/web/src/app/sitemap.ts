import type { MetadataRoute } from "next";
import { SEO_PAGE_DEFAULTS } from "@/content/seo-pages";
import { brand } from "@/lib/brand";
import { listSitemapExtras } from "@/server/seo/service";

// Built per request: new landing pages and noindex switches from the admin appear immediately.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { landings, pages } = await listSitemapExtras();
  const overrides = new Map(pages.map((p) => [p.path, p]));
  const entries: MetadataRoute.Sitemap = SEO_PAGE_DEFAULTS.filter((p) => !overrides.get(p.path)?.noindex).map((p) => ({
    url: p.path === "/" ? `${brand.siteUrl}/` : `${brand.siteUrl}${p.path}`,
    lastModified: overrides.get(p.path)?.updated_at ? new Date(overrides.get(p.path)!.updated_at) : undefined,
    changeFrequency: "weekly",
    priority: p.path === "/" ? 1 : p.group === "Guides" ? 0.6 : 0.8,
  }));
  for (const l of landings) {
    if (overrides.get(`/${l.slug}`)?.noindex) continue;
    entries.push({ url: `${brand.siteUrl}/${l.slug}`, lastModified: new Date(l.updated_at), changeFrequency: "weekly", priority: 0.7 });
  }
  return entries;
}
