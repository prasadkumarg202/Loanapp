import { D } from "./money";
import { FinanceInputError, assertFinite, toPaise, toRupees } from "./money";
import { calculateEmi, rawEmi } from "./emi";

export interface TransferCosts {
  /** Processing fee charged by the new lender, as % of the transferred amount. */
  processingFeePercent: number;
  /** Flat fees: legal, valuation, documentation, stamp duty on new mortgage, etc. */
  otherFees: number;
  /** Foreclosure charge at the current lender (often nil on floating-rate loans to individuals). */
  foreclosureCharge: number;
  /** GST applied to processing fee, in %. */
  gstOnFeesPercent: number;
}

export interface BalanceTransferInput {
  outstandingPrincipal: number;
  currentRatePercent: number;
  remainingMonths: number;
  newRatePercent: number;
  newTenureMonths?: number;
  costs: TransferCosts;
}

export interface BalanceTransferResult {
  currentEmi: number;
  newEmi: number;
  currentRemainingInterest: number;
  newTotalInterest: number;
  grossInterestSaving: number;
  totalTransferCost: number;
  netSaving: number;
  monthlyEmiChange: number;
  /** Months of EMI saving needed to recover transfer costs; null if never. */
  breakEvenMonth: number | null;
  worthConsidering: boolean;
  notes: string[];
}

export function calculateBalanceTransfer(input: BalanceTransferInput): BalanceTransferResult {
  for (const k of ["outstandingPrincipal", "currentRatePercent", "remainingMonths", "newRatePercent"] as const) {
    assertFinite(k, input[k]);
  }
  if (input.outstandingPrincipal <= 0) throw new FinanceInputError("outstandingPrincipal", "Enter the outstanding loan amount");
  const newTenure = input.newTenureMonths ?? input.remainingMonths;

  const current = calculateEmi({
    principal: input.outstandingPrincipal,
    annualRatePercent: input.currentRatePercent,
    tenureMonths: input.remainingMonths,
  });
  const next = calculateEmi({
    principal: input.outstandingPrincipal,
    annualRatePercent: input.newRatePercent,
    tenureMonths: newTenure,
  });

  const c = input.costs;
  const processing = new D(input.outstandingPrincipal).mul(c.processingFeePercent).div(100);
  const gst = processing.mul(c.gstOnFeesPercent).div(100);
  const totalCost = toRupees(processing.plus(gst).plus(c.otherFees).plus(c.foreclosureCharge));

  const grossSaving = toRupees(current.totalInterest - next.totalInterest);
  const netSaving = grossSaving - totalCost;
  const monthlyChange = toPaise(next.emi - current.emi);

  // Break-even: walk month by month comparing cumulative interest paid.
  let breakEven: number | null = null;
  if (totalCost <= 0 && grossSaving > 0) breakEven = 0;
  else {
    let balOld = new D(input.outstandingPrincipal);
    let balNew = new D(input.outstandingPrincipal);
    const rOld = new D(input.currentRatePercent).div(1200);
    const rNew = new D(input.newRatePercent).div(1200);
    const emiOld = rawEmi(balOld, input.currentRatePercent, input.remainingMonths);
    const emiNew = rawEmi(balNew, input.newRatePercent, newTenure);
    let cumSaving = new D(0);
    const horizon = Math.max(input.remainingMonths, newTenure);
    for (let m = 1; m <= horizon; m++) {
      const iOld = balOld.greaterThan(0) ? balOld.mul(rOld) : new D(0);
      const iNew = balNew.greaterThan(0) ? balNew.mul(rNew) : new D(0);
      cumSaving = cumSaving.plus(iOld.minus(iNew));
      balOld = D.max(0, balOld.minus(emiOld.minus(iOld)));
      balNew = D.max(0, balNew.minus(emiNew.minus(iNew)));
      if (cumSaving.greaterThanOrEqualTo(totalCost)) {
        breakEven = m;
        break;
      }
    }
  }

  const notes: string[] = [];
  if (newTenure !== input.remainingMonths) {
    notes.push("The new tenure differs from your remaining tenure, so interest totals are not like-for-like. Compare EMIs too.");
  }
  if (netSaving <= 0) notes.push("At these numbers the transfer costs outweigh the interest saved.");
  if (input.newRatePercent >= input.currentRatePercent) notes.push("The new rate is not lower than your current rate.");

  return {
    currentEmi: current.emi,
    newEmi: next.emi,
    currentRemainingInterest: current.totalInterest,
    newTotalInterest: next.totalInterest,
    grossInterestSaving: grossSaving,
    totalTransferCost: totalCost,
    netSaving,
    monthlyEmiChange: monthlyChange,
    breakEvenMonth: breakEven,
    worthConsidering: netSaving > 0,
    notes,
  };
}
