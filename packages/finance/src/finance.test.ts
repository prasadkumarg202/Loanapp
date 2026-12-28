import { describe, expect, it } from "vitest";
import {
  FinanceInputError,
  buildSchedule,
  calculateBalanceTransfer,
  calculateEligibility,
  calculateEmi,
  compareProducts,
  comparePrepayment,
  DEFAULT_RULES,
  formatINR,
  formatINRCompact,
  maxLoanByLtv,
  planDownPayment,
  planPropertyCost,
  principalForEmi,
  scheduleToCsv,
  scheduleTotals,
  yearlySummary,
  type ComparableProduct,
  type EligibilityInput,
} from "./index";

const floatEmi = (p: number, rate: number, n: number) => {
  const r = rate / 1200;
  return (p * r * (1 + r) ** n) / ((1 + r) ** n - 1);
};

describe("EMI", () => {
  it("matches the textbook formula for common Indian loan sizes", () => {
    for (const [p, rate, n] of [
      [5_000_000, 8.5, 240],
      [1_000_000, 10, 120],
      [7_500_000, 9.15, 360],
      [250_000, 12, 12],
    ] as const) {
      const r = calculateEmi({ principal: p, annualRatePercent: rate, tenureMonths: n });
      expect(r.emi).toBeCloseTo(floatEmi(p, rate, n), 2);
    }
  });

  it("returns the known EMI for ₹50 L at 8.5% over 20 years", () => {
    expect(calculateEmi({ principal: 5_000_000, annualRatePercent: 8.5, tenureMonths: 240 }).emi).toBe(43391.16);
  });

  it("handles zero interest without dividing by zero", () => {
    const r = calculateEmi({ principal: 120_000, annualRatePercent: 0, tenureMonths: 12 });
    expect(r.emi).toBe(10_000);
    expect(r.totalInterest).toBe(0);
    expect(r.totalPayment).toBe(120_000);
  });

  it("totals agree with the schedule and repay exactly the principal", () => {
    const input = { principal: 3_456_789, annualRatePercent: 8.75, tenureMonths: 300 };
    const r = calculateEmi(input);
    const rows = buildSchedule(input);
    const t = scheduleTotals(rows);
    expect(rows).toHaveLength(300);
    expect(rows.at(-1)!.closing).toBe(0);
    expect(t.principal).toBe(3_456_789);
    expect(t.interest).toBe(r.totalInterest);
    expect(r.totalPayment).toBeCloseTo(r.principal + r.totalInterest, 2);
  });

  it("supports the shortest and longest tenures", () => {
    expect(calculateEmi({ principal: 100_000, annualRatePercent: 9, tenureMonths: 1 }).emi).toBe(100_750);
    const long = buildSchedule({ principal: 10_000_000, annualRatePercent: 8.4, tenureMonths: 480 });
    expect(long).toHaveLength(480);
    expect(long.at(-1)!.closing).toBe(0);
  });

  it.each([
    [{ principal: 0, annualRatePercent: 8, tenureMonths: 120 }, "principal"],
    [{ principal: -5, annualRatePercent: 8, tenureMonths: 120 }, "principal"],
    [{ principal: 1e6, annualRatePercent: -1, tenureMonths: 120 }, "annualRatePercent"],
    [{ principal: 1e6, annualRatePercent: 31, tenureMonths: 120 }, "annualRatePercent"],
    [{ principal: 1e6, annualRatePercent: 8, tenureMonths: 0 }, "tenureMonths"],
    [{ principal: 1e6, annualRatePercent: 8, tenureMonths: 12.5 }, "tenureMonths"],
    [{ principal: 1e6, annualRatePercent: 8, tenureMonths: 481 }, "tenureMonths"],
    [{ principal: Number.NaN, annualRatePercent: 8, tenureMonths: 12 }, "principal"],
  ])("rejects invalid input %#", (input, field) => {
    try {
      calculateEmi(input);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(FinanceInputError);
      expect((e as FinanceInputError).field).toBe(field);
    }
  });

  it("summarises by year and exports CSV", () => {
    const rows = buildSchedule({ principal: 1_000_000, annualRatePercent: 9, tenureMonths: 30 });
    const years = yearlySummary(rows);
    expect(years.map((y) => y.year)).toEqual([1, 2, 3]);
    expect(years.at(-1)!.closing).toBe(0);
    const csv = scheduleToCsv(rows).split("\n");
    expect(csv).toHaveLength(31);
    expect(csv[1]).toMatch(/^1,1000000\.00,/);
  });

  it("inverts EMI back to principal", () => {
    const emi = calculateEmi({ principal: 4_000_000, annualRatePercent: 8.6, tenureMonths: 240 }).emi;
    expect(principalForEmi(emi, 8.6, 240)).toBeCloseTo(4_000_000, -1);
  });
});

describe("Prepayment", () => {
  const input = { principal: 5_000_000, annualRatePercent: 8.5, tenureMonths: 240 };
  it("reducing tenure saves more interest than reducing EMI", () => {
    const c = comparePrepayment(input, [{ month: 24, amount: 500_000 }]);
    expect(c.reduceTenure.monthsSaved).toBeGreaterThan(0);
    expect(c.reduceEmi.monthsSaved).toBe(0);
    expect(c.reduceTenure.interestSaved).toBeGreaterThan(c.reduceEmi.interestSaved);
    expect(c.reduceEmi.interestSaved).toBeGreaterThan(0);
    expect(c.reduceEmi.finalEmi).toBeLessThan(43391.16);
  });
  it("a prepayment larger than the balance closes the loan", () => {
    const rows = buildSchedule(input, { prepayments: [{ month: 3, amount: 99_000_000 }] });
    expect(rows).toHaveLength(3);
    expect(rows.at(-1)!.closing).toBe(0);
  });
  it("rejects a non-positive prepayment", () => {
    expect(() => buildSchedule(input, { prepayments: [{ month: 3, amount: 0 }] })).toThrow(FinanceInputError);
  });
});

describe("Eligibility", () => {
  const base: EligibilityInput = {
    ageYears: 32,
    employmentType: "salaried",
    monthlyNetIncome: 120_000,
    otherHouseholdIncome: 0,
    existingMonthlyEmis: 10_000,
    monthlyLivingExpenses: 40_000,
    desiredTenureMonths: 240,
    annualRatePercent: 8.5,
    propertyValue: 8_000_000,
    downPayment: 1_600_000,
  };

  it("uses the tighter of FOIR room and surplus room", () => {
    const r = calculateEligibility(base);
    // FOIR: 60,000 − 10,000 = 50,000; surplus: 120,000 − 40,000 − 10,000 = 70,000.
    expect(r.affordableEmi).toBe(50_000);
    expect(r.kind).toBe("indicative_estimate");
    expect(r.rulesVersion).toBe(DEFAULT_RULES.version);
  });

  it("caps tenure by age at maturity", () => {
    const r = calculateEligibility({ ...base, ageYears: 52 });
    expect(r.effectiveTenureMonths).toBe(96);
    expect(r.warnings.join(" ")).toMatch(/age 60/);
  });

  it("self-employed applicants get a later maturity age", () => {
    const r = calculateEligibility({ ...base, ageYears: 52, employmentType: "self_employed_business" });
    expect(r.effectiveTenureMonths).toBe(156);
  });

  it("co-applicant income raises the income limit", () => {
    const solo = calculateEligibility({ ...base, propertyValue: 30_000_000, downPayment: 7_500_000 });
    const joint = calculateEligibility({
      ...base,
      propertyValue: 30_000_000,
      downPayment: 7_500_000,
      coApplicants: [{ monthlyNetIncome: 80_000, existingMonthlyEmis: 0 }],
    });
    expect(joint.maxLoanByIncome).toBeGreaterThan(solo.maxLoanByIncome);
  });

  it("flags a down payment below the LTV ceiling", () => {
    const r = calculateEligibility({ ...base, downPayment: 200_000 });
    expect(r.limitingFactor).not.toBe("none");
    expect(r.indicativeLoanAmount).toBeLessThanOrEqual(r.maxLoanByLtv);
    expect(r.warnings.some((w) => w.includes("loan-to-value"))).toBe(true);
  });

  it("returns nothing when existing EMIs exhaust income", () => {
    const r = calculateEligibility({ ...base, existingMonthlyEmis: 90_000 });
    expect(r.affordableEmi).toBe(0);
    expect(r.eligible).toBe(false);
  });

  it("is not eligible when too close to the maturity age", () => {
    const r = calculateEligibility({ ...base, ageYears: 59.5 });
    expect(r.eligible).toBe(false);
  });

  it.each([
    [{ ageYears: 17 }, "ageYears"],
    [{ propertyValue: 0 }, "propertyValue"],
    [{ downPayment: 9_000_000 }, "downPayment"],
    [{ monthlyNetIncome: -1 }, "monthlyNetIncome"],
    [{ annualRatePercent: 0 }, "annualRatePercent"],
  ])("rejects %o", (patch, field) => {
    try {
      calculateEligibility({ ...base, ...patch });
      expect.unreachable();
    } catch (e) {
      expect((e as FinanceInputError).field).toBe(field);
    }
  });

  it("applies RBI-style LTV tiers at the boundaries", () => {
    expect(maxLoanByLtv(3_000_000, DEFAULT_RULES)).toEqual({ amount: 2_700_000, ltv: 90 });
    expect(maxLoanByLtv(3_600_000, DEFAULT_RULES)).toEqual({ amount: 3_000_000, ltv: 90 });
    expect(maxLoanByLtv(9_000_000, DEFAULT_RULES)).toEqual({ amount: 7_200_000, ltv: 80 });
    expect(maxLoanByLtv(10_000_000, DEFAULT_RULES).amount).toBe(7_500_000);
    expect(maxLoanByLtv(20_000_000, DEFAULT_RULES)).toEqual({ amount: 15_000_000, ltv: 75 });
  });
});

describe("Balance transfer", () => {
  const costs = { processingFeePercent: 0.5, otherFees: 15_000, foreclosureCharge: 0, gstOnFeesPercent: 18 };
  it("computes net saving after transfer costs", () => {
    const r = calculateBalanceTransfer({
      outstandingPrincipal: 4_000_000,
      currentRatePercent: 9.5,
      remainingMonths: 180,
      newRatePercent: 8.5,
      costs,
    });
    expect(r.grossInterestSaving).toBeGreaterThan(0);
    expect(r.totalTransferCost).toBe(Math.round(4_000_000 * 0.005 * 1.18 + 15_000));
    expect(r.netSaving).toBe(r.grossInterestSaving - r.totalTransferCost);
    expect(r.breakEvenMonth).not.toBeNull();
    expect(r.worthConsidering).toBe(true);
  });
  it("says so when costs exceed savings", () => {
    const r = calculateBalanceTransfer({
      outstandingPrincipal: 500_000,
      currentRatePercent: 9,
      remainingMonths: 12,
      newRatePercent: 8.9,
      costs: { ...costs, otherFees: 50_000 },
    });
    expect(r.worthConsidering).toBe(false);
    expect(r.notes.length).toBeGreaterThan(0);
  });
});

describe("Planners", () => {
  it("adds up property costs and cash needed", () => {
    const r = planPropertyCost({
      agreementValue: 6_000_000,
      stampDutyPercent: 5,
      registrationPercent: 1,
      gstPercent: 0,
      brokeragePercent: 1,
      otherCharges: 50_000,
      interiorsAndMoving: 300_000,
      loanAmount: 4_800_000,
      loanFeesPercent: 0.5,
    });
    expect(r.totalCost).toBe(6_000_000 + 300_000 + 60_000 + 60_000 + 24_000 + 50_000 + 300_000);
    expect(r.cashNeeded).toBe(r.totalCost - 4_800_000);
  });
  it("projects months to a down-payment target", () => {
    const r = planDownPayment({ targetAmount: 1_200_000, currentSavings: 0, monthlySaving: 100_000, expectedAnnualReturnPercent: 0 });
    expect(r.monthsToTarget).toBe(12);
    expect(r.requiredMonthlyFor[0]).toEqual({ months: 12, monthly: 100_000 });
  });
});

describe("Comparison", () => {
  const product = (id: string, patch: Partial<ComparableProduct>): ComparableProduct => ({
    productId: id,
    lenderName: `Sample Lender ${id}`,
    productName: "Home Loan",
    purposes: ["purchase"],
    applicantTypes: ["salaried"],
    minAmount: 500_000,
    maxAmount: 50_000_000,
    minTenureMonths: 12,
    maxTenureMonths: 360,
    rateMinPercent: 8.5,
    rateMaxPercent: 9.5,
    rateType: "floating",
    processingFeePercent: 0.5,
    processingFeeMin: 0,
    processingFeeMax: null,
    otherFlatFees: 0,
    prepaymentNote: "",
    dataStatus: "illustrative",
    lastVerifiedOn: null,
    sourceUrl: null,
    ...patch,
  });
  const a = { loanAmount: 5_000_000, tenureMonths: 240, purpose: "purchase" as const, applicantType: "salaried" as const, ratePoint: "min" as const, gstOnFeesPercent: 18 };

  it("lowest rate is not always the lowest total cost", () => {
    const cheapRate = product("A", { rateMinPercent: 8.4, processingFeePercent: 2, otherFlatFees: 50_000 });
    const lowFee = product("B", { rateMinPercent: 8.41, processingFeePercent: 0 });
    const [first] = compareProducts([cheapRate, lowFee], a, "total_cost");
    expect(first!.product.productId).toBe("B");
    const [byRate] = compareProducts([cheapRate, lowFee], a, "rate");
    expect(byRate!.product.productId).toBe("A");
  });

  it("caps processing fees and pushes misfits to the bottom", () => {
    const capped = product("C", { processingFeePercent: 1, processingFeeMax: 10_000 });
    const misfit = product("D", { purposes: ["top_up"], rateMinPercent: 6 });
    const res = compareProducts([misfit, capped], a);
    expect(res[0]!.product.productId).toBe("C");
    expect(res[0]!.fees).toBe(11_800);
    expect(res[1]!.fits).toBe(false);
    expect(res[1]!.misfits).toContain("Does not offer this loan purpose");
  });
});

describe("Formatting", () => {
  it("uses Indian digit grouping", () => {
    expect(formatINR(1234567)).toBe("₹12,34,567");
    expect(formatINRCompact(4_550_000)).toBe("₹45.5 L");
    expect(formatINRCompact(12_000_000)).toBe("₹1.2 Cr");
  });
});

import { calculateLoanEligibility, LOAN_FAMILY, LOAN_TYPE_RULES } from "./loan-types";

describe("Eligibility for other loan types", () => {
  const base = {
    ageYears: 35,
    employmentType: "salaried" as const,
    monthlyNetIncome: 80_000,
    otherHouseholdIncome: 0,
    existingMonthlyEmis: 5_000,
    monthlyLivingExpenses: 30_000,
    desiredTenureMonths: 60,
    annualRatePercent: 13,
    desiredAmount: 800_000,
  };

  it("personal loans are limited by income only", () => {
    const r = calculateLoanEligibility(base, LOAN_TYPE_RULES.personal);
    expect(r.maxLoanByCollateral).toBeNull();
    expect(r.affordableEmi).toBe(35_000); // min(40,000−5,000, 80,000−30,000−5,000)
    expect(r.indicativeLoanAmount).toBe(800_000);
    expect(r.limitingFactor).toBe("none");
  });

  it("caps personal-loan tenure at the platform assumption", () => {
    const r = calculateLoanEligibility({ ...base, desiredTenureMonths: 120 }, LOAN_TYPE_RULES.personal);
    expect(r.effectiveTenureMonths).toBe(60);
    expect(r.warnings.join(" ")).toMatch(/capped at 60/);
  });

  it("plot loans are limited by the lendable share of value", () => {
    const r = calculateLoanEligibility({ ...base, desiredAmount: 3_000_000, assetValue: 3_000_000, desiredTenureMonths: 180, annualRatePercent: 9.5 }, LOAN_TYPE_RULES.plot_purchase);
    expect(r.maxLoanByCollateral).toBe(2_100_000);
    expect(r.indicativeLoanAmount).toBeLessThanOrEqual(2_100_000);
    expect(["collateral", "income"]).toContain(r.limitingFactor);
  });

  it("accepts a user-set lendable share and validates it", () => {
    const r = calculateLoanEligibility({ ...base, desiredAmount: 1_000_000, assetValue: 2_000_000, ltvPercent: 50, desiredTenureMonths: 120, annualRatePercent: 9.5 }, LOAN_TYPE_RULES.agricultural_land);
    expect(r.maxLoanByCollateral).toBe(1_000_000);
    expect(() => calculateLoanEligibility({ ...base, assetValue: 1, ltvPercent: 95 }, LOAN_TYPE_RULES.plot_purchase)).toThrow(FinanceInputError);
    expect(() => calculateLoanEligibility({ ...base }, LOAN_TYPE_RULES.plot_purchase)).toThrow(/value of the property/);
  });

  it("returns nothing when EMIs exhaust income", () => {
    const r = calculateLoanEligibility({ ...base, existingMonthlyEmis: 60_000 }, LOAN_TYPE_RULES.personal);
    expect(r.eligible).toBe(false);
    expect(r.indicativeLoanAmount).toBe(0);
  });

  it("maps every purpose to a family", () => {
    expect(LOAN_FAMILY.personal).toBe("unsecured");
    expect(LOAN_FAMILY.msme_business).toBe("business");
    expect(LOAN_FAMILY.plot_purchase).toBe("property_backed");
    expect(LOAN_FAMILY.purchase).toBe("home");
  });
});
