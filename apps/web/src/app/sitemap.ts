import type { MetadataRoute } from "next";
import { GUIDES } from "@/content/guides";
import { PAGES } from "@/content/pages";
import { brand } from "@/lib/brand";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    "/", "/compare-home-loans", "/calculators", "/emi-calculator", "/home-loan-eligibility-calculator", "/balance-transfer-calculator",
    "/planners", "/home-loan-documents", "/interest-rates-and-charges", "/guides", "/contact",
    ...Object.keys(PAGES).map((s) => `/${s}`),
    ...GUIDES.map((g) => `/guides/${g.slug}`),
  ];
  return paths.map((p) => ({ url: `${brand.siteUrl}${p}`, changeFrequency: "weekly", priority: p === "/" ? 1 : 0.7 }));
}
