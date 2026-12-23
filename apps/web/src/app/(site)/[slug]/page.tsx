import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContentView } from "@/components/site/ContentView";
import { PAGES } from "@/content/pages";

export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(PAGES).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = PAGES[(await params).slug];
  return page ? { title: page.title, description: page.summary, alternates: { canonical: `/${page.slug}` } } : {};
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const page = PAGES[(await params).slug];
  if (!page) notFound();
  return <ContentView page={page} />;
}
