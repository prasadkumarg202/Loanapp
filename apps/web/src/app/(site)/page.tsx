import Link from "next/link";
import { HeroSheet } from "@/components/calc/HeroSheet";
import { HeroRotator, type HeroSlide } from "@/components/site/HeroRotator";
import { Button, Container } from "@/components/ui";
import { brand } from "@/lib/brand";
import { LOAN_PURPOSES, PURPOSE_GROUPS } from "@/lib/domain";
import { getDict } from "@/lib/i18n-server";
import { GUIDES } from "@/content/guides";
import { seoMetadata } from "@/server/seo/metadata";

export function generateMetadata() {
  return seoMetadata("/");
}

/** Home hero headlines, one per loan type (English). The first is the one search engines see. */
function heroSlides(homeTitle: string, homeLead: string): HeroSlide[] {
  return [
    { key: "home", tab: "Home", title: homeTitle, lead: homeLead, href: "/home-loans", linkLabel: "About home loans →" },
    { key: "personal", tab: "Personal", title: "Personal loans for what matters now", lead: "Weddings, education, medical bills or travel: compare rates and fees on the same amount and tenure, then apply once.", href: "/personal-loans", linkLabel: "About personal loans →" },
    { key: "msme", tab: "MSME business", title: "Business loans to grow your MSME", lead: "Working capital or new equipment: see what your business can support and compare lenders before you apply.", href: "/msme-business-loans", linkLabel: "About MSME business loans →" },
    { key: "plot", tab: "Plot", title: "Plot loans to secure your land", lead: "Buy a residential plot now and build when you're ready. Check what you can borrow and compare plot loan offers.", href: "/plot-loans", linkLabel: "About plot loans →" },
    { key: "farm", tab: "Farm land", title: "Farm land loans, explained simply", lead: "Buying agricultural land? See who lends for it, which documents they ask for and how much you could borrow.", href: "/agricultural-land-loans", linkLabel: "About farm land loans →" },
  ];
}

export default async function HomePage() {
  const { t, locale } = await getDict();
  return (
    <>
      <section className="border-b border-line bg-[linear-gradient(180deg,#F6F8FB_0%,#FFFFFF_70%)]">
        <Container className="grid items-start gap-10 py-12 md:py-16 lg:grid-cols-[1fr_minmax(0,540px)] lg:gap-14">
          <div className="pt-2 lg:pt-8">
            {locale === "en" ? (
              <HeroRotator slides={heroSlides(t.home.title, t.home.lead)} />
            ) : (
              <>
                <h1 className="rise-in max-w-[16ch] text-4xl font-bold md:text-[3.4rem] md:leading-[1.05]"><span className="hero-highlight">{t.home.title}</span></h1>
                <p className="rise-in rise-in-delay-1 mt-5 max-w-[52ch] text-lg text-ink-soft">{t.home.lead}</p>
                <p className="rise-in rise-in-delay-2 mt-3 max-w-[52ch] text-ink-soft"><Link href="/loans">{t.home.alsoOffer}</Link></p>
              </>
            )}
            <div className="rise-in rise-in-delay-3 mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/home-loan-eligibility-calculator">{t.home.checkEligibility}</Link></Button>
              <Button asChild size="lg" variant="outline"><Link href="/compare-home-loans">{t.home.compareOffers}</Link></Button>
            </div>
            <ul className="mt-10 grid max-w-lg gap-3 text-sm text-ink-soft">
              <li className="flex gap-3"><Tick />Estimates are labelled as estimates. Only a lender can approve a loan.</li>
              <li className="flex gap-3"><Tick />No credit check to explore. Nothing is shared without your consent.</li>
              <li className="flex gap-3"><Tick />Fees and how we&apos;re paid are disclosed before you apply.</li>
            </ul>
          </div>
          <HeroSheet t={{ ...t.calc, title: t.home.sheetTitle }} />
        </Container>
      </section>

      <section aria-labelledby="products">
        <Container className="py-16">
          <h2 id="products" className="text-3xl">{t.home.productsTitle}</h2>
          <div className="mt-8 grid gap-10 lg:grid-cols-3">
            {PURPOSE_GROUPS.map((g) => (
              <div key={g.key}>
                <h3 className="border-b-2 border-ink pb-2 text-lg">{g.label}</h3>
                <ul>
                  {LOAN_PURPOSES.filter((p) => p.group === g.key).map((p) => (
                    <li key={p.value} className="border-b border-line">
                      <Link href={p.href} className="group flex items-center justify-between gap-6 py-4 text-ink no-underline hover:no-underline">
                        <span>
                          <span className="block font-display font-semibold group-hover:text-blue">{p.label}</span>
                          <span className="block text-sm text-muted">{p.short}</span>
                        </span>
                        <span aria-hidden className="text-line-strong transition-colors group-hover:text-blue">
                          <svg width="20" height="20" viewBox="0 0 20 20"><path d="M7 4l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-12 flex flex-col gap-4 rounded-lg border border-line bg-canvas p-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-xl">{t.home.lowScoreTitle}</h3>
              <p className="mt-1 max-w-2xl text-ink-soft">{t.home.lowScoreBody}</p>
            </div>
            <Button asChild variant="outline"><Link href="/low-credit-score-loans">{t.home.lowScoreCta}</Link></Button>
          </div>
        </Container>
      </section>

      <section aria-labelledby="how" className="bg-ink text-white">
        <Container className="py-16">
          <h2 id="how" className="text-3xl text-white">{t.home.stepsTitle}</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-5 md:gap-6">
            {t.home.steps.map(([title, body], i) => (
              <li key={title} className="relative md:pt-10">
                <span className="num flex h-8 w-8 items-center justify-center rounded-full border border-white/40 font-display text-sm font-semibold md:absolute md:top-0">{i + 1}</span>
                {i < 4 && <span aria-hidden className="absolute top-4 left-10 hidden h-px w-[calc(100%-1rem)] bg-white/25 md:block" />}
                <p className="mt-3 font-display text-lg font-semibold md:mt-0">{title}</p>
                <p className="mt-1 text-sm text-white/75">{body}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section aria-labelledby="trust">
        <Container className="grid gap-10 py-16 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 id="trust" className="text-3xl">Plain answers before you apply</h2>
            <p className="mt-4 text-ink-soft">A home loan is a twenty-year decision. You should know who is paying whom, and what happens to your information.</p>
          </div>
          <dl className="divide-y divide-line border-y border-line">
            {[
              ["How we earn", `Lenders who partner with ${brand.name} may pay us a fee when a loan we referred is disbursed. That fee never changes the rate or charges you're offered, and every partner relationship is listed on our How we earn page.`],
              ["Who decides", "Calculators and eligibility checks here are estimates. Approval, the final rate and the sanctioned amount come only from the lender, in writing."],
              ["Your information", "We collect only what the application needs, store documents privately, and share your file with a lender only after you consent to that specific lender."],
              ["Lender names", "We show a lender's name and products only when we're authorised to. Anything else on the site is clearly marked as illustrative."],
            ].map(([k, v]) => (
              <div key={k} className="grid gap-1 py-5 sm:grid-cols-[160px_1fr] sm:gap-6">
                <dt className="font-display font-semibold">{k}</dt>
                <dd className="text-ink-soft">{v}</dd>
              </div>
            ))}
          </dl>
        </Container>
      </section>

      <section aria-labelledby="learn" className="border-t border-line bg-canvas">
        <Container className="py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="learn" className="text-3xl">Understand the loan before you sign</h2>
            <Link href="/guides">All guides</Link>
          </div>
          <ul className="mt-8 grid gap-x-10 gap-y-6 md:grid-cols-3">
            {GUIDES.slice(0, 6).map((g) => (
              <li key={g.slug}>
                <Link href={`/guides/${g.slug}`} className="font-display text-lg font-semibold text-ink">{g.title}</Link>
                <p className="mt-1 text-sm text-muted">{g.summary}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>
    </>
  );
}

function Tick() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" className="mt-0.5 shrink-0" aria-hidden>
      <circle cx="9" cy="9" r="8.25" fill="#E6F5F2" stroke="#0E8F7E" strokeWidth="1.5" />
      <path d="M5.5 9.2l2.3 2.3 4.7-4.9" fill="none" stroke="#0E8F7E" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
