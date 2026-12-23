import { D } from "./money";
import { FinanceInputError, assertFinite, toRupees } from "./money";
import { principalForEmi } from "./emi";

export type EmploymentType = "salaried" | "self_employed_professional" | "self_employed_business" | "nri_salaried";

export interface LtvTier {
  /** Upper bound of loan amount for this tier (inclusive). null = no upper bound. */
  upTo: number | null;
  maxLtvPercent: number;
}

/**
 * Platform-level, lender-neutral assumptions. These are NOT any lender's
 * underwriting policy. Every value is editable in the admin portal and is
 * shown to the user next to the estimate.
 */
export interface EligibilityRules {
  version: string;
  /** Share of gross monthly income that all EMIs together may consume. */
  foirPercent: number;
  minAge: number;
  maxAgeAtMaturity: Record<EmploymentType, number>;
  maxTenureMonths: number;
  minTenureMonths: number;
  ltvTiers: LtvTier[];
  /** Fraction of income kept aside for living costs when the user leaves expenses blank. */
  defaultExpenseSharePercent: number;
  sourceNote: string;
}

export const DEFAULT_RULES: EligibilityRules = {
  version: "platform-default-2026-10",
  foirPercent: 50,
  minAge: 21,
  maxAgeAtMaturity: {
    salaried: 60,
    nri_salaried: 60,
    self_employed_professional: 65,
    self_employed_business: 65,
  },
  maxTenureMonths: 360,
  minTenureMonths: 12,
  // RBI's LTV ceilings for individual housing loans by loan size. Verify against
  // the current RBI direction before production use; lenders may apply lower caps.
  ltvTiers: [
    { upTo: 3_000_000, maxLtvPercent: 90 },
    { upTo: 7_500_000, maxLtvPercent: 80 },
    { upTo: null, maxLtvPercent: 75 },
  ],
  defaultExpenseSharePercent: 0,
  sourceNote:
    "Platform assumptions for an indicative estimate. Loan-to-value tiers follow RBI ceilings for individual housing loans; affordability and age limits are conservative platform defaults, not any lender's policy.",
};

export interface IncomeSource {
  monthlyNetIncome: number;
  existingMonthlyEmis: number;
}

export interface EligibilityInput {
  ageYears: number;
  employmentType: EmploymentType;
  monthlyNetIncome: number;
  otherHouseholdIncome: number;
  existingMonthlyEmis: number;
  monthlyLivingExpenses: number;
  desiredTenureMonths: number;
  annualRatePercent: number;
  propertyValue: number;
  downPayment: number;
  coApplicants?: IncomeSource[];
}

export type LimitingFactor = "income" | "ltv" | "down_payment" | "none";

export interface EligibilityStep {
  label: string;
  value: number | string;
  note?: string;
}

export interface EligibilityResult {
  kind: "indicative_estimate";
  rulesVersion: string;
  eligible: boolean;
  affordableEmi: number;
  effectiveTenureMonths: number;
  maxLoanByIncome: number;
  maxLoanByLtv: number;
  loanNeeded: number;
  indicativeLoanAmount: number;
  ltvPercentApplied: number;
  limitingFactor: LimitingFactor;
  steps: EligibilityStep[];
  warnings: string[];
}

export function ltvCapFor(loanAmount: number, rules: EligibilityRules): number {
  for (const tier of rules.ltvTiers) {
    if (tier.upTo === null || loanAmount <= tier.upTo) return tier.maxLtvPercent;
  }
  return rules.ltvTiers.at(-1)?.maxLtvPercent ?? 75;
}

/**
 * Largest loan permitted by the tiered LTV ceilings for a property value.
 * Tiers are by loan size, so we take the best result across tiers where the
 * loan still sits inside that tier.
 */
export function maxLoanByLtv(propertyValue: number, rules: EligibilityRules): { amount: number; ltv: number } {
  let best = { amount: 0, ltv: 0 };
  let lower = 0;
  for (const tier of rules.ltvTiers) {
    const byLtv = (propertyValue * tier.maxLtvPercent) / 100;
    const capped = tier.upTo === null ? byLtv : Math.min(byLtv, tier.upTo);
    if (capped > lower && capped > best.amount) best = { amount: toRupees(capped), ltv: tier.maxLtvPercent };
    if (tier.upTo !== null) lower = tier.upTo;
  }
  return best;
}

function validate(input: EligibilityInput): void {
  for (const [k, v] of Object.entries(input)) {
    if (k === "coApplicants" || k === "employmentType") continue;
    assertFinite(k, v as number);
    if ((v as number) < 0) throw new FinanceInputError(k, `${k} cannot be negative`);
  }
  if (input.ageYears < 18 || input.ageYears > 80) throw new FinanceInputError("ageYears", "Age must be between 18 and 80");
  if (input.propertyValue <= 0) throw new FinanceInputError("propertyValue", "Enter the property value");
  if (input.downPayment > input.propertyValue) {
    throw new FinanceInputError("downPayment", "Down payment cannot exceed the property value");
  }
  if (input.annualRatePercent <= 0 || input.annualRatePercent > 30) {
    throw new FinanceInputError("annualRatePercent", "Enter an interest rate between 0.01% and 30%");
  }
}

export function calculateEligibility(input: EligibilityInput, rules: EligibilityRules = DEFAULT_RULES): EligibilityResult {
  validate(input);
  const warnings: string[] = [];
  const steps: EligibilityStep[] = [];

  const co = input.coApplicants ?? [];
  const totalIncome = new D(input.monthlyNetIncome)
    .plus(input.otherHouseholdIncome)
    .plus(co.reduce((s, c) => s + c.monthlyNetIncome, 0));
  const totalExistingEmis = new D(input.existingMonthlyEmis).plus(co.reduce((s, c) => s + c.existingMonthlyEmis, 0));
  steps.push({ label: "Combined monthly income considered", value: toRupees(totalIncome) });
  steps.push({ label: "Existing EMIs", value: toRupees(totalExistingEmis) });

  // 1. Affordability: the tighter of the FOIR limit and what's left after expenses.
  const foirRoom = totalIncome.mul(rules.foirPercent).div(100).minus(totalExistingEmis);
  const expenses =
    input.monthlyLivingExpenses > 0
      ? new D(input.monthlyLivingExpenses)
      : totalIncome.mul(rules.defaultExpenseSharePercent).div(100);
  const surplusRoom = totalIncome.minus(expenses).minus(totalExistingEmis);
  const affordableEmi = Math.max(0, toRupees(D.min(foirRoom, surplusRoom)));
  steps.push({
    label: `EMI room at ${rules.foirPercent}% of income, less existing EMIs`,
    value: Math.max(0, toRupees(foirRoom)),
  });
  steps.push({ label: "Income left after living expenses and EMIs", value: Math.max(0, toRupees(surplusRoom)) });
  steps.push({ label: "Indicative affordable EMI (lower of the two)", value: affordableEmi });

  // 2. Tenure: capped by age at maturity and platform maximum.
  const maxAge = rules.maxAgeAtMaturity[input.employmentType];
  const monthsToMaxAge = Math.max(0, Math.floor((maxAge - input.ageYears) * 12));
  const effectiveTenureMonths = Math.min(input.desiredTenureMonths, rules.maxTenureMonths, monthsToMaxAge);
  if (input.ageYears < rules.minAge) warnings.push(`Most lenders require applicants to be at least ${rules.minAge}.`);
  if (effectiveTenureMonths < input.desiredTenureMonths) {
    warnings.push(
      `Tenure reduced to ${effectiveTenureMonths} months so the loan ends by age ${maxAge} (platform assumption for this employment type).`,
    );
  }
  steps.push({ label: "Tenure used", value: `${effectiveTenureMonths} months` });

  if (effectiveTenureMonths < rules.minTenureMonths) {
    warnings.push("The remaining working years are too short for a typical home-loan tenure. A younger co-applicant may help.");
  }

  // 3. Loan supportable by income.
  const maxByIncome =
    effectiveTenureMonths >= rules.minTenureMonths
      ? toRupees(principalForEmi(affordableEmi, input.annualRatePercent, effectiveTenureMonths))
      : 0;
  steps.push({ label: "Loan your income can support", value: maxByIncome });

  // 4. Property constraints.
  const ltv = maxLoanByLtv(input.propertyValue, rules);
  const loanNeeded = toRupees(input.propertyValue - input.downPayment);
  steps.push({ label: `Maximum loan by loan-to-value (${ltv.ltv}%)`, value: ltv.amount });
  steps.push({ label: "Loan needed (property value − down payment)", value: loanNeeded });

  const candidates: [LimitingFactor, number][] = [
    ["income", maxByIncome],
    ["ltv", ltv.amount],
    ["down_payment", loanNeeded],
  ];
  candidates.sort((a, b) => a[1] - b[1]);
  const [factor, amount] = candidates[0]!;
  const indicative = Math.max(0, amount);
  const limitingFactor: LimitingFactor = indicative >= loanNeeded ? "none" : factor;

  if (loanNeeded > ltv.amount) {
    warnings.push(
      `The loan needed exceeds the ${ltv.ltv}% loan-to-value ceiling. You would need about ${toRupees(
        loanNeeded - ltv.amount,
      ).toLocaleString("en-IN")} more as down payment.`,
    );
  }
  if (affordableEmi === 0) warnings.push("Existing EMIs and expenses leave no room for a new EMI at these assumptions.");

  steps.push({ label: "Indicative loan amount", value: indicative });

  return {
    kind: "indicative_estimate",
    rulesVersion: rules.version,
    eligible: indicative > 0 && effectiveTenureMonths >= rules.minTenureMonths,
    affordableEmi,
    effectiveTenureMonths,
    maxLoanByIncome: maxByIncome,
    maxLoanByLtv: ltv.amount,
    loanNeeded,
    indicativeLoanAmount: indicative,
    ltvPercentApplied: ltv.ltv,
    limitingFactor,
    steps,
    warnings,
  };
}
