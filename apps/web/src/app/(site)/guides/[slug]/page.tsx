import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContentView } from "@/components/site/ContentView";
import { GUIDES } from "@/content/guides";

export const dynamicParams = false;
export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const g = GUIDES.find((x) => x.slug === slug);
  return g ? { title: g.title, description: g.summary, alternates: { canonical: `/guides/${g.slug}` } } : {};
}
export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) notFound();
  return <ContentView page={{ ...g, related: GUIDES.filter((x) => x.slug !== g.slug).slice(0, 4).map((x) => ({ label: x.title, href: `/guides/${x.slug}` })) }} crumbs={[{ label: "Guides", href: "/guides" }]} />;
}
