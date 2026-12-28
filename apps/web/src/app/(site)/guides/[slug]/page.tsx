import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContentView } from "@/components/site/ContentView";
import { GUIDES } from "@/content/guides";
import { seoMetadata } from "@/server/seo/metadata";

// Rendered per request so SEO changes made in the admin apply immediately.
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const g = GUIDES.find((x) => x.slug === slug);
  return g ? seoMetadata(`/guides/${g.slug}`) : {};
}
export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) notFound();
  return <ContentView page={{ ...g, related: GUIDES.filter((x) => x.slug !== g.slug).slice(0, 4).map((x) => ({ label: x.title, href: `/guides/${x.slug}` })) }} crumbs={[{ label: "Guides", href: "/guides" }]} />;
}
