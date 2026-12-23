import { D, type Dec, FinanceInputError, assertFinite, toPaise } from "./money";

export const LIMITS = {
  minPrincipal: 1,
  maxPrincipal: 1_000_000_000, // ₹100 crore — guards against typos, not a lending limit
  minRate: 0,
  maxRate: 30,
  minTenureMonths: 1,
  maxTenureMonths: 480,
} as const;

export interface EmiInput {
  principal: number;
  annualRatePercent: number;
  tenureMonths: number;
}

export interface EmiResult {
  principal: number;
  emi: number;
  totalPayment: number;
  totalInterest: number;
  tenureMonths: number;
  annualRatePercent: number;
}

export function validateEmiInput(input: EmiInput): void {
  assertFinite("principal", input.principal);
  assertFinite("annualRatePercent", input.annualRatePercent);
  assertFinite("tenureMonths", input.tenureMonths);
  if (input.principal < LIMITS.minPrincipal || input.principal > LIMITS.maxPrincipal) {
    throw new FinanceInputError("principal", "Loan amount must be between ₹1 and ₹100 crore");
  }
  if (input.annualRatePercent < LIMITS.minRate || input.annualRatePercent > LIMITS.maxRate) {
    throw new FinanceInputError("annualRatePercent", "Interest rate must be between 0% and 30% a year");
  }
  if (
    !Number.isInteger(input.tenureMonths) ||
    input.tenureMonths < LIMITS.minTenureMonths ||
    input.tenureMonths > LIMITS.maxTenureMonths
  ) {
    throw new FinanceInputError("tenureMonths", "Tenure must be a whole number of months from 1 to 480");
  }
}

export function monthlyRate(annualRatePercent: number): Dec {
  return new D(annualRatePercent).div(12).div(100);
}

/**
 * Unrounded EMI: P × r × (1+r)^n / ((1+r)^n − 1), or P / n at zero interest.
 */
export function rawEmi(principal: Dec | number, annualRatePercent: number, tenureMonths: number): Dec {
  const p = new D(principal);
  const r = monthlyRate(annualRatePercent);
  if (r.isZero()) return p.div(tenureMonths);
  const growth = r.plus(1).pow(tenureMonths);
  return p.mul(r).mul(growth).div(growth.minus(1));
}

/**
 * Indicative EMI. Totals are derived from the paise-rounded schedule so that
 * "total interest" agrees exactly with the amortization table shown to users.
 */
export function calculateEmi(input: EmiInput): EmiResult {
  validateEmiInput(input);
  const schedule = buildSchedule(input);
  const totalInterest = schedule.reduce((s, row) => s.plus(row.interest), new D(0));
  const totalPayment = schedule.reduce((s, row) => s.plus(row.payment), new D(0));
  return {
    principal: input.principal,
    emi: toPaise(rawEmi(input.principal, input.annualRatePercent, input.tenureMonths)),
    totalPayment: toPaise(totalPayment),
    totalInterest: toPaise(totalInterest),
    tenureMonths: input.tenureMonths,
    annualRatePercent: input.annualRatePercent,
  };
}

/** Principal that a given EMI can service: P = EMI × ((1+r)^n − 1) / (r × (1+r)^n). */
export function principalForEmi(emi: number, annualRatePercent: number, tenureMonths: number): number {
  if (emi <= 0 || tenureMonths <= 0) return 0;
  const r = monthlyRate(annualRatePercent);
  if (r.isZero()) return toPaise(new D(emi).mul(tenureMonths));
  const growth = r.plus(1).pow(tenureMonths);
  return toPaise(new D(emi).mul(growth.minus(1)).div(r.mul(growth)));
}

export interface Prepayment {
  /** Instalment number (1-based) after which the lump sum is paid. */
  month: number;
  amount: number;
}

export type PrepaymentStrategy = "reduce-tenure" | "reduce-emi";

export interface ScheduleRow {
  month: number;
  opening: number;
  payment: number;
  interest: number;
  principal: number;
  prepayment: number;
  closing: number;
}

export interface ScheduleOptions {
  prepayments?: Prepayment[];
  strategy?: PrepaymentStrategy;
}

/**
 * Month-by-month amortization. Interest is rounded to paise each month; the
 * final instalment is trimmed so the closing balance lands exactly on zero.
 */
export function buildSchedule(input: EmiInput, options: ScheduleOptions = {}): ScheduleRow[] {
  validateEmiInput(input);
  const strategy = options.strategy ?? "reduce-tenure";
  const prepayByMonth = new Map<number, number>();
  for (const p of options.prepayments ?? []) {
    assertFinite("prepayment.amount", p.amount);
    if (p.amount <= 0 || !Number.isInteger(p.month) || p.month < 1) {
      throw new FinanceInputError("prepayments", "Each prepayment needs a positive amount and a valid month");
    }
    prepayByMonth.set(p.month, (prepayByMonth.get(p.month) ?? 0) + p.amount);
  }

  const r = monthlyRate(input.annualRatePercent);
  let balance = new D(input.principal);
  let emi = new D(toPaise(rawEmi(balance, input.annualRatePercent, input.tenureMonths)));
  const rows: ScheduleRow[] = [];

  for (let month = 1; balance.greaterThan(0) && month <= LIMITS.maxTenureMonths; month++) {
    const opening = balance;
    const interest = new D(toPaise(opening.mul(r)));
    let payment = emi;
    let principalPart = payment.minus(interest);
    if (principalPart.greaterThanOrEqualTo(opening) || month === input.tenureMonths) {
      // Final instalment (or rounding remainder): clear the balance exactly.
      principalPart = opening;
      payment = opening.plus(interest);
    }
    let closing = opening.minus(principalPart);

    let prepaid = new D(0);
    const lump = prepayByMonth.get(month);
    if (lump && closing.greaterThan(0)) {
      prepaid = D.min(new D(lump), closing);
      closing = closing.minus(prepaid);
      if (strategy === "reduce-emi" && closing.greaterThan(0)) {
        const remaining = input.tenureMonths - month;
        if (remaining > 0) emi = new D(toPaise(rawEmi(closing, input.annualRatePercent, remaining)));
      }
    }

    rows.push({
      month,
      opening: toPaise(opening),
      payment: toPaise(payment),
      interest: toPaise(interest),
      principal: toPaise(principalPart),
      prepayment: toPaise(prepaid),
      closing: toPaise(closing),
    });
    balance = closing;
  }
  return rows;
}

export interface YearRow {
  year: number;
  payment: number;
  interest: number;
  principal: number;
  prepayment: number;
  closing: number;
}

/** Group a monthly schedule into loan years (instalments 1–12 = year 1). */
export function yearlySummary(rows: ScheduleRow[]): YearRow[] {
  const years = new Map<number, YearRow>();
  for (const row of rows) {
    const year = Math.ceil(row.month / 12);
    const y = years.get(year) ?? { year, payment: 0, interest: 0, principal: 0, prepayment: 0, closing: 0 };
    y.payment = toPaise(new D(y.payment).plus(row.payment));
    y.interest = toPaise(new D(y.interest).plus(row.interest));
    y.principal = toPaise(new D(y.principal).plus(row.principal));
    y.prepayment = toPaise(new D(y.prepayment).plus(row.prepayment));
    y.closing = row.closing;
    years.set(year, y);
  }
  return [...years.values()];
}

export function scheduleTotals(rows: ScheduleRow[]) {
  const sum = (k: keyof ScheduleRow) => toPaise(rows.reduce((s, r) => s.plus(r[k]), new D(0)));
  return {
    months: rows.length,
    payment: sum("payment"),
    interest: sum("interest"),
    principal: sum("principal"),
    prepayment: sum("prepayment"),
  };
}

export function scheduleToCsv(rows: ScheduleRow[]): string {
  const header = "Instalment,Opening balance,EMI paid,Interest,Principal,Prepayment,Closing balance";
  const lines = rows.map((r) =>
    [
      String(r.month),
      ...[r.opening, r.payment, r.interest, r.principal, r.prepayment, r.closing].map((v) => v.toFixed(2)),
    ].join(","),
  );
  return [header, ...lines].join("\n");
}
