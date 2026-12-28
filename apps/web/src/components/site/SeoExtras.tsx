import { Container } from "@/components/ui";
import { SEO_PAGE_DEFAULTS } from "@/content/seo-pages";
import { brand } from "@/lib/brand";
import { getPageSeo, getSeoSettings, type Faq } from "@/server/seo/service";
import { RichText } from "./RichText";

const ld = (data: unknown) => (
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
);

export function FaqList({ faqs }: { faqs: Faq[] }) {
  return (
    <div className="mt-6 divide-y divide-line border-y border-line">
      {faqs.map((f) => (
        <details key={f.q} className="group py-4">
          <summary className="cursor-pointer list-none font-semibold text-ink marker:hidden">{f.q}</summary>
          <p className="mt-2">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export const faqJsonLd = (faqs: Faq[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
});

function breadcrumbs(path: string) {
  const parts = path.split("/").filter(Boolean);
  if (!parts.length) return null;
  const items = [{ name: "Home", url: `${brand.siteUrl}/` }];
  let acc = "";
  for (const p of parts) {
    acc += `/${p}`;
    const d = SEO_PAGE_DEFAULTS.find((x) => x.path === acc);
    items.push({ name: d?.label ?? p.replace(/-/g, " "), url: `${brand.siteUrl}${acc}` });
  }
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url })),
  };
}

/**
 * Rendered by the public layout under every page: the SEO manager's optional
 * content section and FAQs for this URL, plus structured data (organisation on
 * the home page, breadcrumbs, FAQ).
 */
export async function SeoExtras({ path }: { path: string }) {
  if (!path || path.startsWith("/account") || path.startsWith("/apply") || path.startsWith("/login")) return null;
  const [o, s] = await Promise.all([getPageSeo(path), getSeoSettings()]);
  const crumbs = breadcrumbs(path);
  const org =
    path === "/"
      ? {
          "@context": "https://schema.org",
          "@type": "Organization",
          name: s.organization_name || brand.name,
          url: `${brand.siteUrl}/`,
          ...(s.organization_logo_url ? { logo: s.organization_logo_url } : {}),
          ...(brand.supportEmail && !brand.supportEmail.endsWith("@example.com") ? { email: brand.supportEmail } : {}),
        }
      : null;
  const faqs = (o?.faqs ?? []).filter((f) => f.q && f.a);
  const hasBlock = !!(o?.content_body?.trim() || faqs.length);
  return (
    <>
      {org && ld(org)}
      {crumbs && ld(crumbs)}
      {faqs.length > 0 && ld(faqJsonLd(faqs))}
      {hasBlock && (
        <section aria-labelledby="seo-more" className="border-t border-line bg-paper">
          <Container className="py-10 md:py-14">
            <div className="max-w-3xl">
              {o?.content_heading && <h2 id="seo-more" className="text-2xl md:text-3xl">{o.content_heading}</h2>}
              {o?.content_body?.trim() && <RichText text={o.content_body} className="prose-content mt-4" />}
              {faqs.length > 0 && (
                <>
                  <h3 id={o?.content_heading ? undefined : "seo-more"} className="mt-8 text-xl">Frequently asked questions</h3>
                  <FaqList faqs={faqs} />
                </>
              )}
            </div>
          </Container>
        </section>
      )}
    </>
  );
}
