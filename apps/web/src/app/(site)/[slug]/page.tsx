import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentView } from "@/components/site/ContentView";
import { RichText } from "@/components/site/RichText";
import { FaqList, faqJsonLd } from "@/components/site/SeoExtras";
import { Button, Container } from "@/components/ui";
import { PAGES } from "@/content/pages";
import { brand } from "@/lib/brand";
import { seoMetadata } from "@/server/seo/metadata";
import { getPublishedLanding } from "@/server/seo/service";

// Built-in loan pages plus keyword landing pages created in Admin → SEO.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (PAGES[slug]) return seoMetadata(`/${slug}`);
  const l = await getPublishedLanding(slug);
  if (!l) return {};
  return seoMetadata(`/${slug}`, { title: l.title, description: l.description, keywords: [l.focus_keyword], alternates: { canonical: `/${slug}` } });
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = PAGES[slug];
  if (page) return <ContentView page={page} />;

  const l = await getPublishedLanding(slug);
  if (!l) notFound();
  const faqs = l.faqs.filter((f) => f.q && f.a);
  const webPage = { "@context": "https://schema.org", "@type": "WebPage", name: l.title, description: l.description, url: `${brand.siteUrl}/${l.slug}` };
  return (
    <Container className="py-10 md:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(webPage).replace(/</g, "\\u003c") }} />
      {faqs.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(faqs)).replace(/</g, "\\u003c") }} />}
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted"><Link href="/">Home</Link> / <span>{l.heading}</span></nav>
      <article className="max-w-3xl">
        <h1 className="rise-in text-4xl md:text-5xl">{l.heading}</h1>
        {l.intro && <p className="mt-4 max-w-[60ch] text-xl text-ink-soft">{l.intro}</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild><Link href={l.cta_href || "/home-loan-eligibility-calculator"}>{l.cta_label || "Check your eligibility"}</Link></Button>
          <Button asChild variant="outline"><Link href="/compare-home-loans">Compare offers</Link></Button>
        </div>
        {l.body.trim() && <RichText text={l.body} className="prose-content mt-10" />}
        {faqs.length > 0 && (
          <section className="mt-10">
            <h2 className="text-2xl">Frequently asked questions</h2>
            <FaqList faqs={faqs} />
          </section>
        )}
      </article>
    </Container>
  );
}
