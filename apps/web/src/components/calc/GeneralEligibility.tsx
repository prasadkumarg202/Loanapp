"use client";
import Link from "next/link";
import { useState } from "react";
import {
  calculateLoanEligibility,
  FinanceInputError,
  formatINR,
  formatINRCompact,
  LOAN_TYPE_RULES,
  type EmploymentType,
  type LoanTypeRules,
} from "@loanapp/finance";
import { Badge, Button, Notice, Panel, Select } from "@/components/ui";
import { EMPLOYMENT_TYPES } from "@/lib/domain";
import { NumField } from "./fields";

const APPLY_PURPOSE: Record<LoanTypeRules["purpose"], string> = {
  personal: "personal",
  plot_purchase: "plot_purchase",
  agricultural_land: "agricultural_land",
  loan_against_property: "loan_against_property",
};

const LIMIT_TEXT = {
  income: "Your income and existing EMIs set the limit.",
  collateral: "The lendable share of the property's value sets the limit.",
  none: "The amount you want is within every limit.",
} as const;

export function GeneralEligibility({ type }: { type: LoanTypeRules["purpose"] }) {
  const rules = LOAN_TYPE_RULES[type];
  const secured = rules.defaultLtvPercent !== null;
  const personal = type === "personal";
  const [s, set] = useState({
    employment: "salaried" as EmploymentType,
    age: 32,
    income: 80_000,
    otherIncome: 0,
    emis: 0,
    expenses: 30_000,
    amount: personal ? 300_000 : 2_000_000,
    asset: personal ? 0 : 3_000_000,
    ltv: rules.defaultLtvPercent ?? 0,
    months: personal ? 36 : Math.min(rules.maxTenureMonths, 120),
    rate: rules.defaultRatePercent,
  });
  const u = <K extends keyof typeof s>(k: K) => (v: (typeof s)[K]) => set((p) => ({ ...p, [k]: v }));

  let r: ReturnType<typeof calculateLoanEligibility> | FinanceInputError;
  try {
    r = calculateLoanEligibility(
      {
        ageYears: s.age,
        employmentType: s.employment,
        monthlyNetIncome: s.income,
        otherHouseholdIncome: s.otherIncome,
        existingMonthlyEmis: s.emis,
        monthlyLivingExpenses: s.expenses,
        desiredTenureMonths: s.months,
        annualRatePercent: s.rate,
        desiredAmount: s.amount,
        assetValue: secured ? s.asset : undefined,
        ltvPercent: secured ? s.ltv : undefined,
      },
      rules,
    );
  } catch (e) {
    r = e instanceof FinanceInputError ? e : new FinanceInputError("_", "Check the inputs");
  }

  const tenurePresets = personal ? [12, 24, 36, 48, 60] : [60, 120, 180].filter((m) => m <= rules.maxTenureMonths);

  return (
    <div className="grid gap-8 lg:grid-cols-[400px_1fr]">
      <Panel className="space-y-5 p-5">
        <div className="space-y-1.5">
          <label htmlFor="gemp" className="text-sm font-semibold">How do you earn?</label>
          <Select id="gemp" value={s.employment} onChange={(e) => u("employment")(e.target.value as EmploymentType)}>
            {EMPLOYMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </div>
        <NumField label="Your age" value={s.age} onChange={u("age")} min={18} max={70} suffix="years" />
        <NumField label="Monthly take-home income" value={s.income} onChange={u("income")} min={0} max={2_000_000} step={5_000} prefix="₹" hint="After tax" />
        <NumField label="Other regular household income" value={s.otherIncome} onChange={u("otherIncome")} min={0} max={1_000_000} step={5_000} prefix="₹" />
        <NumField label="Existing EMIs" value={s.emis} onChange={u("emis")} min={0} max={500_000} step={1_000} prefix="₹" hint="All loans and card EMIs" />
        <NumField label="Monthly living expenses" value={s.expenses} onChange={u("expenses")} min={0} max={1_000_000} step={5_000} prefix="₹" />
        <NumField label="Amount you want to borrow" value={s.amount} onChange={u("amount")} min={personal ? 25_000 : 100_000} max={personal ? 4_000_000 : 50_000_000} step={personal ? 10_000 : 100_000} prefix="₹" hint={formatINRCompact(s.amount)} />
        {secured && (
          <>
            <NumField label={type === "loan_against_property" ? "Market value of your property" : type === "agricultural_land" ? "Price of the land" : "Price of the plot"} value={s.asset} onChange={u("asset")} min={100_000} max={100_000_000} step={100_000} prefix="₹" hint={formatINRCompact(s.asset)} />
            <NumField label="Share of value a lender may finance" value={s.ltv} onChange={u("ltv")} min={10} max={90} step={5} suffix="%" hint={`Platform default ${rules.defaultLtvPercent}%`} />
          </>
        )}
        <NumField label="Tenure" value={s.months} onChange={u("months")} min={rules.minTenureMonths} max={rules.maxTenureMonths} suffix="months" presets={tenurePresets.map((m) => ({ label: m % 12 === 0 ? `${m / 12} yrs` : `${m} mo`, value: m }))} />
        <NumField label="Interest rate assumed" value={s.rate} onChange={u("rate")} min={6} max={30} step={0.25} suffix="%" decimals />
      </Panel>

      <div className="min-w-0 space-y-6" aria-live="polite">
        {r instanceof FinanceInputError ? (
          <Notice tone="danger" title="Check the inputs">{r.message}</Notice>
        ) : (
          <>
            <Panel className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="info">Indicative estimate</Badge>
                {r.eligible ? <Badge tone="success">Within these assumptions</Badge> : <Badge tone="warn">Needs a closer look</Badge>}
              </div>
              <dl className="mt-4 grid gap-5 sm:grid-cols-3">
                <div>
                  <dt className="text-sm text-muted">Indicative loan amount</dt>
                  <dd className="num font-display text-4xl font-bold">{formatINRCompact(r.indicativeLoanAmount)}</dd>
                </div>
                <div><dt className="text-sm text-muted">Affordable EMI</dt><dd className="num text-lg font-semibold">{formatINR(r.affordableEmi)}</dd></div>
                <div><dt className="text-sm text-muted">Your income supports</dt><dd className="num text-lg font-semibold">{formatINRCompact(r.maxLoanByIncome)}</dd></div>
              </dl>
              <p className="mt-4 text-sm text-ink-soft">{LIMIT_TEXT[r.limitingFactor]}</p>
              {r.warnings.length > 0 && <ul className="mt-4 space-y-2">{r.warnings.map((w) => <li key={w}><Notice tone="warn">{w}</Notice></li>)}</ul>}
              <div className="mt-5 flex flex-wrap gap-2">
                <Button asChild><Link href={`/apply?purpose=${APPLY_PURPOSE[type]}`}>Start an application</Link></Button>
                {type !== "agricultural_land" && (
                  <Button asChild variant="outline">
                    <Link href={`/compare-home-loans?purpose=${APPLY_PURPOSE[type]}&amount=${Math.max(r.indicativeLoanAmount, personal ? 25_000 : 100_000)}&years=${Math.max(1, Math.round(r.effectiveTenureMonths / 12))}`}>Compare offers</Link>
                  </Button>
                )}
              </div>
            </Panel>
            <Panel className="overflow-hidden">
              <h2 className="border-b border-line px-5 py-3 text-lg">How we worked it out</h2>
              <table className="data-table"><tbody>
                {r.steps.map((st) => <tr key={st.label}><td>{st.label}</td><td className="num text-right font-semibold">{typeof st.value === "number" ? formatINR(st.value) : st.value}</td></tr>)}
              </tbody></table>
            </Panel>
            <Notice tone="info" title="What this is — and isn't">
              {rules.note} EMIs are capped at {rules.foirPercent}% of income. This doesn&apos;t check your credit report and isn&apos;t a pre-approval.
            </Notice>
          </>
        )}
      </div>
    </div>
  );
}
