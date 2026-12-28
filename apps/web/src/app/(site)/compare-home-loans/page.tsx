import type { ComparableProduct, EmploymentType, LoanPurpose } from "@loanapp/finance";
import { LOAN_PURPOSES } from "@/lib/domain";
import { CompareOffers } from "@/components/calc/CompareOffers";
import { Container, Notice, PageHeader } from "@/components/ui";
import { publishedProducts } from "@/server/customer/service";
import { seoMetadata } from "@/server/seo/metadata";

export const dynamic = "force-dynamic";
export function generateMetadata() {
  return seoMetadata("/compare-home-loans");
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  let products: ComparableProduct[] = [];
  let failed = false;
  try {
    products = (await publishedProducts()).map((p) => ({
      productId: p.id,
      lenderName: p.partner,
      productName: p.name,
      purposes: p.purposes as LoanPurpose[],
      applicantTypes: p.applicant_types as EmploymentType[],
      minAmount: p.min_amount,
      maxAmount: p.max_amount,
      minTenureMonths: p.min_tenure_months,
      maxTenureMonths: p.max_tenure_months,
      rateMinPercent: p.rate_min,
      rateMaxPercent: p.rate_max,
      rateType: p.rate_type,
      processingFeePercent: p.processing_fee_percent,
      processingFeeMin: p.processing_fee_min,
      processingFeeMax: p.processing_fee_max,
      otherFlatFees: p.other_flat_fees,
      prepaymentNote: p.prepayment_note,
      dataStatus: p.data_status,
      lastVerifiedOn: p.verified_on,
      sourceUrl: p.source_url,
      considersLowCreditScore: p.considers_low_credit_score,
    }));
  } catch {
    failed = true;
  }
  const amount = Number(sp.amount);
  const years = Number(sp.years);
  return (
    <Container className="py-12">
      <PageHeader title="Compare loans" lead="Every product priced on the same amount, tenure and fee assumptions, so the comparison is fair." />
      <div className="mt-8">
        {failed ? (
          <Notice tone="danger" title="Offers couldn't be loaded">Please refresh in a minute. The calculators still work while we fix this.</Notice>
        ) : (
          <CompareOffers products={products} initial={{
            amount: amount >= 25_000 && amount <= 100_000_000 ? amount : 5_000_000,
            years: years >= 1 && years <= 30 ? Math.round(years) : 20,
            purpose: LOAN_PURPOSES.find((p) => p.value === sp.purpose)?.value,
            lowScore: sp.lowScore === "1",
          }} />
        )}
      </div>
    </Container>
  );
}
