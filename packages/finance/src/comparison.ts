import { D, toRupees } from "./money";
import { calculateEmi } from "./emi";
import type { EmploymentType } from "./eligibility";

export type LoanPurpose =
  | "purchase"
  | "construction"
  | "plot_construction"
  | "renovation"
  | "balance_transfer"
  | "top_up"
  | "loan_against_property"
  | "plot_purchase"
  | "agricultural_land"
  | "personal"
  | "msme_business";

export type DataStatus = "illustrative" | "unverified" | "verified";

/** Product data as stored, independent of any one user's scenario. */
export interface ComparableProduct {
  productId: string;
  lenderName: string;
  productName: string;
  purposes: LoanPurpose[];
  applicantTypes: EmploymentType[];
  minAmount: number;
  maxAmount: number;
  minTenureMonths: number;
  maxTenureMonths: number;
  rateMinPercent: number;
  rateMaxPercent: number;
  rateType: "floating" | "fixed" | "hybrid";
  processingFeePercent: number;
  processingFeeMin: number;
  processingFeeMax: number | null;
  otherFlatFees: number;
  prepaymentNote: string;
  dataStatus: DataStatus;
  lastVerifiedOn: string | null;
  sourceUrl: string | null;
  /** Lender has said it considers applicants with low or no credit scores. */
  considersLowCreditScore?: boolean;
}

export interface ComparisonAssumptions {
  loanAmount: number;
  tenureMonths: number;
  purpose: LoanPurpose;
  applicantType: EmploymentType;
  /** Which end of each published range to price at. */
  ratePoint: "min" | "max";
  gstOnFeesPercent: number;
  /** Only show products that consider low or thin credit histories. */
  lowCreditScoreOnly?: boolean;
}

export interface ComparedOffer {
  product: ComparableProduct;
  rateUsed: number;
  emi: number;
  totalInterest: number;
  fees: number;
  totalCost: number;
  fits: boolean;
  misfits: string[];
}

export type SortKey = "total_cost" | "emi" | "fees" | "rate";

export function feesFor(p: ComparableProduct, loanAmount: number, gstPercent: number): number {
  let fee = new D(loanAmount).mul(p.processingFeePercent).div(100);
  fee = D.max(fee, p.processingFeeMin);
  if (p.processingFeeMax !== null) fee = D.min(fee, p.processingFeeMax);
  const gst = fee.mul(gstPercent).div(100);
  return toRupees(fee.plus(gst).plus(p.otherFlatFees));
}

/**
 * Prices every product under ONE set of assumptions so the comparison is
 * like-for-like. Total cost = interest over the full tenure + disclosed fees.
 */
export function compareProducts(
  products: ComparableProduct[],
  a: ComparisonAssumptions,
  sort: SortKey = "total_cost",
): ComparedOffer[] {
  const offers = products.map((product) => {
    const misfits: string[] = [];
    if (!product.purposes.includes(a.purpose)) misfits.push("Does not offer this loan purpose");
    if (!product.applicantTypes.includes(a.applicantType)) misfits.push("Not listed for this applicant type");
    if (a.loanAmount < product.minAmount || a.loanAmount > product.maxAmount) misfits.push("Loan amount outside product range");
    if (a.tenureMonths < product.minTenureMonths || a.tenureMonths > product.maxTenureMonths) {
      misfits.push("Tenure outside product range");
    }
    if (a.lowCreditScoreOnly && !product.considersLowCreditScore) misfits.push("Not listed as considering low credit scores");
    const rateUsed = a.ratePoint === "min" ? product.rateMinPercent : product.rateMaxPercent;
    const emi = calculateEmi({ principal: a.loanAmount, annualRatePercent: rateUsed, tenureMonths: a.tenureMonths });
    const fees = feesFor(product, a.loanAmount, a.gstOnFeesPercent);
    return {
      product,
      rateUsed,
      emi: emi.emi,
      totalInterest: toRupees(emi.totalInterest),
      fees,
      totalCost: toRupees(emi.totalInterest) + fees,
      fits: misfits.length === 0,
      misfits,
    };
  });

  const key: Record<SortKey, (o: ComparedOffer) => number> = {
    total_cost: (o) => o.totalCost,
    emi: (o) => o.emi,
    fees: (o) => o.fees,
    rate: (o) => o.rateUsed,
  };
  return offers.sort((x, y) => Number(y.fits) - Number(x.fits) || key[sort](x) - key[sort](y));
}
