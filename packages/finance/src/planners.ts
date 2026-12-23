import { D, FinanceInputError, assertFinite, toRupees } from "./money";
import { buildSchedule, scheduleTotals, type EmiInput, type Prepayment } from "./emi";

/* ---------- Property purchase cost planner ---------- */

export interface PropertyCostInput {
  agreementValue: number;
  /** Stamp duty varies by state, buyer and property; the user enters it. */
  stampDutyPercent: number;
  registrationPercent: number;
  /** GST applies to some under-construction purchases; 0 for ready, completed property. */
  gstPercent: number;
  brokeragePercent: number;
  otherCharges: number; // society transfer, maintenance deposit, parking, legal
  interiorsAndMoving: number;
  loanAmount: number;
  loanFeesPercent: number;
}

export interface PropertyCostResult {
  lines: { label: string; amount: number }[];
  totalCost: number;
  cashNeeded: number;
  loanAmount: number;
  loanToCostPercent: number;
}

export function planPropertyCost(i: PropertyCostInput): PropertyCostResult {
  for (const [k, v] of Object.entries(i)) {
    assertFinite(k, v);
    if (v < 0) throw new FinanceInputError(k, `${k} cannot be negative`);
  }
  if (i.agreementValue <= 0) throw new FinanceInputError("agreementValue", "Enter the agreement value");
  const pct = (p: number) => toRupees(new D(i.agreementValue).mul(p).div(100));
  const lines = [
    { label: "Agreement value", amount: toRupees(i.agreementValue) },
    { label: "Stamp duty", amount: pct(i.stampDutyPercent) },
    { label: "Registration", amount: pct(i.registrationPercent) },
    { label: "GST", amount: pct(i.gstPercent) },
    { label: "Brokerage", amount: pct(i.brokeragePercent) },
    { label: "Loan processing and legal fees", amount: toRupees(new D(i.loanAmount).mul(i.loanFeesPercent).div(100)) },
    { label: "Other charges", amount: toRupees(i.otherCharges) },
    { label: "Interiors and moving", amount: toRupees(i.interiorsAndMoving) },
  ];
  const total = lines.reduce((s, l) => s + l.amount, 0);
  return {
    lines,
    totalCost: total,
    loanAmount: toRupees(i.loanAmount),
    cashNeeded: Math.max(0, total - toRupees(i.loanAmount)),
    loanToCostPercent: total > 0 ? Math.round((i.loanAmount / total) * 1000) / 10 : 0,
  };
}

/* ---------- Down-payment savings planner ---------- */

export interface SavingsPlanInput {
  targetAmount: number;
  currentSavings: number;
  monthlySaving: number;
  expectedAnnualReturnPercent: number;
}

export interface SavingsPlanResult {
  monthsToTarget: number | null;
  projection: { month: number; balance: number }[];
  requiredMonthlyFor: { months: number; monthly: number }[];
}

export function planDownPayment(i: SavingsPlanInput): SavingsPlanResult {
  for (const [k, v] of Object.entries(i)) assertFinite(k, v);
  if (i.targetAmount <= 0) throw new FinanceInputError("targetAmount", "Enter a target amount");
  const r = new D(i.expectedAnnualReturnPercent).div(1200);
  let bal = new D(i.currentSavings);
  const projection = [{ month: 0, balance: toRupees(bal) }];
  let monthsToTarget: number | null = bal.greaterThanOrEqualTo(i.targetAmount) ? 0 : null;
  for (let m = 1; m <= 360 && monthsToTarget === null; m++) {
    bal = bal.mul(r.plus(1)).plus(i.monthlySaving);
    if (m % 3 === 0 || bal.greaterThanOrEqualTo(i.targetAmount)) projection.push({ month: m, balance: toRupees(bal) });
    if (bal.greaterThanOrEqualTo(i.targetAmount)) monthsToTarget = m;
  }
  // Monthly saving needed to hit target in N months (future value of annuity).
  const requiredMonthlyFor = [12, 24, 36, 60].map((n) => {
    const growth = r.plus(1).pow(n);
    const fvCurrent = new D(i.currentSavings).mul(growth);
    const gap = new D(i.targetAmount).minus(fvCurrent);
    const factor = r.isZero() ? new D(n) : growth.minus(1).div(r);
    return { months: n, monthly: Math.max(0, toRupees(gap.div(factor))) };
  });
  return { monthsToTarget, projection, requiredMonthlyFor };
}

/* ---------- Prepayment simulator ---------- */

export interface PrepaymentComparison {
  baseline: ReturnType<typeof scheduleTotals>;
  reduceTenure: ReturnType<typeof scheduleTotals> & { interestSaved: number; monthsSaved: number; finalEmi: number };
  reduceEmi: ReturnType<typeof scheduleTotals> & { interestSaved: number; monthsSaved: number; finalEmi: number };
}

export function comparePrepayment(input: EmiInput, prepayments: Prepayment[]): PrepaymentComparison {
  const base = buildSchedule(input);
  const tenure = buildSchedule(input, { prepayments, strategy: "reduce-tenure" });
  const emi = buildSchedule(input, { prepayments, strategy: "reduce-emi" });
  const bt = scheduleTotals(base);
  const lastEmi = (rows: ReturnType<typeof buildSchedule>) => rows.at(-2)?.payment ?? rows.at(-1)?.payment ?? 0;
  const enrich = (rows: ReturnType<typeof buildSchedule>) => {
    const t = scheduleTotals(rows);
    return {
      ...t,
      interestSaved: toRupees(bt.interest - t.interest),
      monthsSaved: bt.months - t.months,
      finalEmi: lastEmi(rows),
    };
  };
  return { baseline: bt, reduceTenure: enrich(tenure), reduceEmi: enrich(emi) };
}
