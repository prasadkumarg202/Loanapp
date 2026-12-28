import "server-only";
import type { Metadata } from "next";
import { seoDefaultFor } from "@/content/seo-pages";
import { getPageSeo, getSeoSettings } from "./service";

/**
 * Page metadata = built-in defaults, then the page's own values, then whatever
 * the SEO manager set in the admin panel for this path (admin wins).
 */
export async function seoMetadata(path: string, base: Metadata = {}): Promise<Metadata> {
  const [o, settings] = await Promise.all([getPageSeo(path), getSeoSettings()]);
  const d = seoDefaultFor(path);
  const title = o?.title || (typeof base.title === "string" ? base.title : undefined) || d?.title;
  const description = o?.description || base.description || d?.description;
  const keywords = [o?.focus_keyword, ...(o?.keywords ?? [])].filter((k): k is string => !!k && k.trim().length > 0);
  const image = o?.og_image_url || settings.default_og_image_url;
  const canonical = o?.canonical_url || (base.alternates?.canonical as string | undefined) || path;
  return {
    ...base,
    ...(path === "/" && title ? { title: { absolute: title } } : title ? { title } : {}),
    description,
    ...(keywords.length ? { keywords } : {}),
    alternates: { ...base.alternates, canonical },
    openGraph: { ...base.openGraph, title: title ?? undefined, description: description ?? undefined, url: canonical, ...(image ? { images: [{ url: image }] } : {}) },
    twitter: { card: image ? "summary_large_image" : "summary", title: title ?? undefined, description: description ?? undefined },
    ...(o?.noindex ? { robots: { index: false, follow: true } } : base.robots ? { robots: base.robots } : {}),
  };
}

/** Metadata for routes with no built-in defaults (dynamic pages): only admin overrides are applied. */
export const withSeo = seoMetadata;
