import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";
import { getSeoSettings } from "@/server/seo/service";

export const dynamic = "force-dynamic";

const ALWAYS_PRIVATE = ["/account", "/apply", "/admin", "/api", "/login", "/r/"];

export default async function robots(): Promise<MetadataRoute.Robots> {
  if (process.env.SITE_NOINDEX === "true") {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  const s = await getSeoSettings();
  const extra = s.robots_disallow.filter((p) => p.startsWith("/") && !ALWAYS_PRIVATE.includes(p));
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: [...ALWAYS_PRIVATE, ...extra] }],
    sitemap: `${brand.siteUrl}/sitemap.xml`,
    host: brand.siteUrl,
  };
}
