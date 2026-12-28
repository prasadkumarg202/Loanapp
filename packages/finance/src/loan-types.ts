import { D, FinanceInputError, assertFinite, toRupees } from "./money";
import { principalForEmi } from "./emi";
import type { EmploymentType, EligibilityStep, IncomeSource } from "./eligibility";
import type { LoanPurpose } from "./comparison";

/**
 * How each loan purpose is assessed. Home-loan purposes use the RBI housing
 * LTV tiers in eligibility.ts. The others below use PLATFORM ASSUMPTIONS —
 * conservative defaults shown to the user and editable, not any lender's policy.
 */
export type LoanFamily = "home" | "property_backed" | "unsecured" | "business";

export const LOAN_FAMILY: Record<LoanPurpose, LoanFamily> = {
  purchase: "home",
  construction: "home",
  plot_construction: "home",
  renovation: "home",
  balance_transfer: "home",
  top_up: "home",
  loan_against_property: "property_backed",
  plot_purchase: "property_backed",
  agricultural_land: "property_backed",
  personal: "unsecured",
  msme_business: "business",
};

export interface LoanTypeRules {
  purpose: "personal" | "plot_purchase" | "agricultural_land" | "loan_against_property";
  label: string;
  version: string;
  foirPercent: number;
  minTenureMonths: number;
  maxTenureMonths: number;
  maxAgeAtMaturity: Record<EmploymentType, number>;
  /** Share of the asset's value assumed lendable. null = unsecured. */
  defaultLtvPercent: number | null;
  defaultRatePercent: number;
  note: string;
}

const AGE_60_65: Record<EmploymentType, number> = {
  salaried: 60,
  nri_salaried: 60,
  self_employed_professional: 65,
  self_employed_business: 65,
};

export const LOAN_TYPE_RULES: Record<LoanTypeRules["purpose"], LoanTypeRules> = {
  personal: {
    purpose: "personal",
    label: "Personal loan",
    version: "platform-personal-2026-10",
    foirPercent: 50,
    minTenureMonths: 6,
    maxTenureMonths: 60,
    maxAgeAtMaturity: AGE_60_65,
    defaultLtvPercent: null,
    defaultRatePercent: 13,
    note: "Unsecured: the limit comes from your income and existing EMIs only. Lenders also weigh your credit history heavily.",
  },
  plot_purchase: {
    purpose: "plot_purchase",
    label: "Plot purchase loan",
    version: "platform-plot-2026-10",
    foirPercent: 50,
    minTenureMonths: 12,
    maxTenureMonths: 180,
    maxAgeAtMaturity: AGE_60_65,
    defaultLtvPercent: 70,
    defaultRatePercent: 9.5,
    note: "Plot-only loans are not housing loans, so housing LTV tiers don't apply. The share of value assumed here is a conservative platform default you can change.",
  },
  agricultural_land: {
    purpose: "agricultural_land",
    label: "Agricultural land purchase loan",
    version: "platform-agriland-2026-10",
    foirPercent: 50,
    minTenureMonths: 12,
    maxTenureMonths: 120,
    maxAgeAtMaturity: { ...AGE_60_65, salaried: 65 },
    defaultLtvPercent: 70,
    defaultRatePercent: 9.5,
    note: "Lenders usually assess farm income and land records, and some states restrict who may buy agricultural land. Treat this as a rough affordability check only.",
  },
  loan_against_property: {
    purpose: "loan_against_property",
    label: "Loan against property",
    version: "platform-lap-2026-10",
    foirPercent: 50,
    minTenureMonths: 12,
    maxTenureMonths: 180,
    maxAgeAtMaturity: { ...AGE_60_65, salaried: 65 },
    defaultLtvPercent: 60,
    defaultRatePercent: 10,
    note: "Lenders lend a smaller share of value against property than for a home purchase. The share assumed here is a platform default you can change.",
  },
};

export interface GeneralEligibilityInput {
  ageYears: number;
  employmentType: EmploymentType;
  monthlyNetIncome: number;
  otherHouseholdIncome: number;
  existingMonthlyEmis: number;
  monthlyLivingExpenses: number;
  desiredTenureMonths: number;
  annualRatePercent: number;
  /** Amount the applicant wants to borrow. */
  desiredAmount: number;
  /** Value of the plot, land or property, for secured types. */
  assetValue?: number;
  /** Override for the platform's LTV assumption (secured types only). */
  ltvPercent?: number;
  coApplicants?: IncomeSource[];
}

export interface GeneralEligibilityResult {
  kind: "indicative_estimate";
  rulesVersion: string;
  eligible: boolean;
  affordableEmi: number;
  effectiveTenureMonths: number;
  maxLoanByIncome: number;
  maxLoanByCollateral: number | null;
  ltvPercentApplied: number | null;
  desiredAmount: number;
  indicativeLoanAmount: number;
  limitingFactor: "income" | "collateral" | "none";
  steps: EligibilityStep[];
  warnings: string[];
}

export function calculateLoanEligibility(input: GeneralEligibilityInput, rules: LoanTypeRules): GeneralEligibilityResult {
  for (const k of ["ageYears", "monthlyNetIncome", "otherHouseholdIncome", "existingMonthlyEmis", "monthlyLivingExpenses", "desiredTenureMonths", "annualRatePercent", "desiredAmount"] as const) {
    assertFinite(k, input[k]);
    if (input[k] < 0) throw new FinanceInputError(k, `${k} cannot be negative`);
  }
  if (input.ageYears < 18 || input.ageYears > 80) throw new FinanceInputError("ageYears", "Age must be between 18 and 80");
  if (input.annualRatePercent <= 0 || input.annualRatePercent > 36) throw new FinanceInputError("annualRatePercent", "Enter an interest rate between 0.01% and 36%");
  if (input.desiredAmount <= 0) throw new FinanceInputError("desiredAmount", "Enter how much you want to borrow");
  const secured = rules.defaultLtvPercent !== null;
  const ltv = secured ? (input.ltvPercent ?? rules.defaultLtvPercent!) : null;
  if (secured) {
    if (!input.assetValue || input.assetValue <= 0) throw new FinanceInputError("assetValue", "Enter the value of the property or land");
    if (ltv! <= 0 || ltv! > 90) throw new FinanceInputError("ltvPercent", "Lendable share must be between 1% and 90%");
  }

  const steps: EligibilityStep[] = [];
  const warnings: string[] = [];
  const co = input.coApplicants ?? [];
  const income = new D(input.monthlyNetIncome).plus(input.otherHouseholdIncome).plus(co.reduce((s, c) => s + c.monthlyNetIncome, 0));
  const emis = new D(input.existingMonthlyEmis).plus(co.reduce((s, c) => s + c.existingMonthlyEmis, 0));
  const foirRoom = income.mul(rules.foirPercent).div(100).minus(emis);
  const surplus = income.minus(input.monthlyLivingExpenses).minus(emis);
  const affordableEmi = Math.max(0, toRupees(D.min(foirRoom, surplus)));
  steps.push({ label: "Combined monthly income considered", value: toRupees(income) });
  steps.push({ label: "Existing EMIs", value: toRupees(emis) });
  steps.push({ label: `EMI room at ${rules.foirPercent}% of income, less existing EMIs`, value: Math.max(0, toRupees(foirRoom)) });
  steps.push({ label: "Income left after living expenses and EMIs", value: Math.max(0, toRupees(surplus)) });
  steps.push({ label: "Indicative affordable EMI (lower of the two)", value: affordableEmi });

  const maxAge = rules.maxAgeAtMaturity[input.employmentType];
  const monthsToMaxAge = Math.max(0, Math.floor((maxAge - input.ageYears) * 12));
  const tenure = Math.min(input.desiredTenureMonths, rules.maxTenureMonths, monthsToMaxAge);
  if (input.desiredTenureMonths > rules.maxTenureMonths) warnings.push(`Tenure capped at ${rules.maxTenureMonths} months, the platform's assumption for this loan type.`);
  if (monthsToMaxAge < input.desiredTenureMonths && monthsToMaxAge < rules.maxTenureMonths) warnings.push(`Tenure reduced so the loan ends by age ${maxAge}.`);
  steps.push({ label: "Tenure used", value: `${tenure} months` });

  const byIncome = tenure >= rules.minTenureMonths ? toRupees(principalForEmi(affordableEmi, input.annualRatePercent, tenure)) : 0;
  steps.push({ label: "Loan your income can support", value: byIncome });

  let byCollateral: number | null = null;
  if (secured) {
    byCollateral = toRupees(new D(input.assetValue!).mul(ltv!).div(100));
    steps.push({ label: `Lendable share of value (${ltv}% assumed)`, value: byCollateral });
  }

  const cap = Math.min(byIncome, byCollateral ?? Number.POSITIVE_INFINITY);
  const indicative = Math.max(0, Math.min(cap, input.desiredAmount));
  let limitingFactor: GeneralEligibilityResult["limitingFactor"] = "none";
  if (indicative < input.desiredAmount) limitingFactor = byCollateral !== null && byCollateral < byIncome ? "collateral" : "income";
  steps.push({ label: "Indicative loan amount", value: indicative });

  if (affordableEmi === 0) warnings.push("Existing EMIs and expenses leave no room for a new EMI at these assumptions.");
  if (tenure < rules.minTenureMonths) warnings.push("The tenure available is too short for this loan type.");

  return {
    kind: "indicative_estimate",
    rulesVersion: rules.version,
    eligible: indicative > 0 && tenure >= rules.minTenureMonths,
    affordableEmi,
    effectiveTenureMonths: tenure,
    maxLoanByIncome: byIncome,
    maxLoanByCollateral: byCollateral,
    ltvPercentApplied: ltv,
    desiredAmount: toRupees(input.desiredAmount),
    indicativeLoanAmount: toRupees(indicative),
    limitingFactor,
    steps,
    warnings,
  };
}
