import Link from "next/link";
import { Button, Container, Notice } from "@/components/ui";
import type { ContentPage } from "@/content/types";
import { brand } from "@/lib/brand";
import { getDict } from "@/lib/i18n-server";

export async function ContentView({ page, crumbs = [], children }: { page: ContentPage; crumbs?: { label: string; href: string }[]; children?: React.ReactNode }) {
  const { locale, t } = await getDict();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": page.faq ? "FAQPage" : "WebPage",
    name: page.title,
    description: page.summary,
    url: `${brand.siteUrl}/${page.slug}`,
    ...(page.faq ? { mainEntity: page.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) } : {}),
  };
  return (
    <Container className="py-10 md:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted">
        <Link href="/">Home</Link>
        {crumbs.map((c) => (
          <span key={c.href}> / <Link href={c.href}>{c.label}</Link></span>
        ))}
      </nav>
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_280px]">
        <article>
          <h1 className="rise-in text-4xl md:text-5xl">{page.title}</h1>
          <p className="rise-in rise-in-delay-1 mt-4 max-w-[60ch] text-xl text-ink-soft">{page.summary}</p>
          {locale !== "en" && <Notice className="mt-6" tone="info">{t.common.englishOnly}</Notice>}
          {page.draftLegal && (
            <Notice className="mt-6" tone="warn" title="Draft pending legal review">
              This page is a working draft for the MVP. It must be reviewed and approved by qualified counsel before launch.
            </Notice>
          )}
          {page.cta && (
            <div className="mt-8 flex flex-wrap gap-3">
              {page.cta.map((c, i) => (
                <Button key={c.href} asChild variant={i === 0 ? "primary" : "outline"}><Link href={c.href}>{c.label}</Link></Button>
              ))}
            </div>
          )}
          <div className="prose-content mt-10">
            {page.body.map((b, i) => {
              if ("h" in b) return <h2 key={i}>{b.h}</h2>;
              if ("p" in b) return <p key={i}>{b.p}</p>;
              if ("ul" in b) return <ul key={i}>{b.ul.map((x) => <li key={x}>{x}</li>)}</ul>;
              if ("ol" in b) return <ol key={i}>{b.ol.map((x) => <li key={x}>{x}</li>)}</ol>;
              return <Notice key={i} tone={b.tone ?? "info"} className="my-6 text-[15px]">{b.note}</Notice>;
            })}
            {page.faq && (
              <div className="mt-6 divide-y divide-line border-y border-line">
                {page.faq.map((f) => (
                  <details key={f.q} className="group py-4">
                    <summary className="cursor-pointer list-none font-semibold text-ink marker:hidden">{f.q}</summary>
                    <p className="mt-2">{f.a}</p>
                  </details>
                ))}
              </div>
            )}
          </div>
          {children}
        </article>
        <aside className="space-y-6 lg:pt-28">
          {page.related && (
            <nav aria-label="Related" className="border-t-2 border-ink pt-4">
              <p className="mb-3 font-display font-semibold">Related</p>
              <ul className="space-y-2 text-sm">{page.related.map((r) => <li key={r.href}><Link href={r.href}>{r.label}</Link></li>)}</ul>
            </nav>
          )}
          <div className="border-t-2 border-ink pt-4 text-sm">
            <p className="mb-3 font-display font-semibold">Work out your numbers</p>
            <ul className="space-y-2">
              <li><Link href="/emi-calculator">EMI calculator</Link></li>
              <li><Link href="/home-loan-eligibility-calculator">Eligibility estimate</Link></li>
              <li><Link href="/compare-home-loans">Compare lenders</Link></li>
            </ul>
          </div>
        </aside>
      </div>
    </Container>
  );
}
