import Link from "next/link";
import { EligibilityCalculator } from "@/components/calc/EligibilityCalculator";
import { GeneralEligibility } from "@/components/calc/GeneralEligibility";
import { Button, Container, Notice, PageHeader, cn } from "@/components/ui";
import { seoMetadata } from "@/server/seo/metadata";

export function generateMetadata() {
  return seoMetadata("/home-loan-eligibility-calculator");
}

const TYPES = [
  ["home", "Home loan"],
  ["personal", "Personal loan"],
  ["plot_purchase", "Plot loan"],
  ["agricultural_land", "Farm land"],
  ["loan_against_property", "Loan against property"],
  ["msme_business", "Business loan"],
] as const;
type T = (typeof TYPES)[number][0];

export default async function Page({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type: raw } = await searchParams;
  const type: T = TYPES.some(([k]) => k === raw) ? (raw as T) : "home";
  return (
    <Container className="py-12">
      <PageHeader title="How much can I borrow?" lead="An indicative estimate from your income and existing EMIs. Every step of the working is shown. No documents, no credit check." />
      <nav aria-label="Loan type" className="mt-6 flex flex-wrap gap-2">
        {TYPES.map(([k, l]) => (
          <Link key={k} href={k === "home" ? "?" : `?type=${k}`} aria-current={type === k ? "page" : undefined}
            className={cn("rounded-full border px-4 py-1.5 text-sm no-underline hover:no-underline", type === k ? "border-ink bg-ink text-white" : "border-line text-ink hover:border-ink")}>
            {l}
          </Link>
        ))}
      </nav>
      <div className="mt-8">
        {type === "home" ? (
          <EligibilityCalculator />
        ) : type === "msme_business" ? (
          <div className="max-w-2xl space-y-4">
            <Notice tone="info" title="Business loans are assessed on the business">
              Lenders look at bank statement credits, turnover, profit in your ITR, GST returns and how long you&apos;ve traded — too many factors for a fair quick estimate. Apply with your business details and we&apos;ll match you with lenders whose criteria fit.
            </Notice>
            <div className="flex flex-wrap gap-2">
              <Button asChild><Link href="/apply?purpose=msme_business">Start a business loan application</Link></Button>
              <Button asChild variant="outline"><Link href="/msme-business-loans">How business loans work</Link></Button>
            </div>
          </div>
        ) : (
          <GeneralEligibility key={type} type={type} />
        )}
      </div>
    </Container>
  );
}
