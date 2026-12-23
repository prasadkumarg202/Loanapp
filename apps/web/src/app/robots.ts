import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/account", "/apply", "/admin", "/api", "/login", "/r/"] }],
    sitemap: `${brand.siteUrl}/sitemap.xml`,
  };
}
