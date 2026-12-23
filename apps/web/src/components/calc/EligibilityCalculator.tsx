"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  calculateEligibility,
  DEFAULT_RULES,
  FinanceInputError,
  formatINR,
  formatINRCompact,
  type EmploymentType,
} from "@loanapp/finance";
import { Badge, Button, Notice, Panel, Select } from "@/components/ui";
import { EMPLOYMENT_TYPES } from "@/lib/domain";
import { NumField, TENURE_PRESETS } from "./fields";

const LIMIT_TEXT = {
  income: "Your income and existing EMIs set the limit.",
  ltv: "The loan-to-value ceiling for this property price sets the limit.",
  down_payment: "The amount you need is below every other limit.",
  none: "Every limit is above the amount you need.",
} as const;

export function EligibilityCalculator() {
  const [s, set] = useState({
    age: 32,
    employment: "salaried" as EmploymentType,
    income: 120_000,
    otherIncome: 0,
    emis: 0,
    expenses: 35_000,
    years: 20,
    rate: 8.75,
    property: 7_500_000,
    down: 1_500_000,
    coIncome: 0,
    coEmis: 0,
  });
  const [withCo, setWithCo] = useState(false);
  const u = <K extends keyof typeof s>(k: K) => (v: (typeof s)[K]) => set((p) => ({ ...p, [k]: v }));

  const run = (co: boolean) => {
    try {
      return calculateEligibility({
        ageYears: s.age,
        employmentType: s.employment,
        monthlyNetIncome: s.income,
        otherHouseholdIncome: s.otherIncome,
        existingMonthlyEmis: s.emis,
        monthlyLivingExpenses: s.expenses,
        desiredTenureMonths: s.years * 12,
        annualRatePercent: s.rate,
        propertyValue: s.property,
        downPayment: Math.min(s.down, s.property),
        coApplicants: co ? [{ monthlyNetIncome: s.coIncome, existingMonthlyEmis: s.coEmis }] : [],
      });
    } catch (e) {
      return e instanceof FinanceInputError ? e : new FinanceInputError("_", "Check the inputs");
    }
  };
  const solo = useMemo(() => run(false), [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const joint = useMemo(() => (withCo ? run(true) : null), [s, withCo]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = joint ?? solo;

  return (
    <div className="grid gap-8 lg:grid-cols-[400px_1fr]">
      <Panel className="space-y-5 p-5">
        <div className="space-y-1.5">
          <label htmlFor="emp" className="text-sm font-semibold">How do you earn?</label>
          <Select id="emp" value={s.employment} onChange={(e) => u("employment")(e.target.value as EmploymentType)}>
            {EMPLOYMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </div>
        <NumField label="Your age" value={s.age} onChange={u("age")} min={18} max={70} suffix="years" />
        <NumField label="Monthly take-home income" value={s.income} onChange={u("income")} min={0} max={2_000_000} step={5_000} prefix="₹" hint="After tax" />
        <NumField label="Other regular household income" value={s.otherIncome} onChange={u("otherIncome")} min={0} max={1_000_000} step={5_000} prefix="₹" hint="Rent, pension" />
        <NumField label="Existing EMIs" value={s.emis} onChange={u("emis")} min={0} max={500_000} step={1_000} prefix="₹" hint="All loans and card EMIs" />
        <NumField label="Monthly living expenses" value={s.expenses} onChange={u("expenses")} min={0} max={1_000_000} step={5_000} prefix="₹" />
        <NumField label="Property value" value={s.property} onChange={u("property")} min={500_000} max={50_000_000} step={100_000} prefix="₹" hint={formatINRCompact(s.property)} />
        <NumField label="Down payment you can make" value={s.down} onChange={u("down")} min={0} max={Math.max(s.property, 1)} step={50_000} prefix="₹" hint={formatINRCompact(s.down)} />
        <NumField label="Interest rate assumed" value={s.rate} onChange={u("rate")} min={5} max={15} step={0.05} suffix="%" decimals />
        <NumField label="Tenure you'd like" value={s.years} onChange={u("years")} min={5} max={30} suffix="years" presets={TENURE_PRESETS} />
        <fieldset className="space-y-4 border-t border-line pt-4">
          <legend className="sr-only">Co-applicant</legend>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={withCo} onChange={(e) => setWithCo(e.target.checked)} className="h-4 w-4 accent-blue" />
            Add a co-applicant&apos;s income
          </label>
          {withCo && (
            <>
              <NumField label="Co-applicant's take-home income" value={s.coIncome} onChange={u("coIncome")} min={0} max={2_000_000} step={5_000} prefix="₹" />
              <NumField label="Co-applicant's existing EMIs" value={s.coEmis} onChange={u("coEmis")} min={0} max={500_000} step={1_000} prefix="₹" />
            </>
          )}
        </fieldset>
      </Panel>

      <div className="min-w-0 space-y-6" aria-live="polite">
        {r instanceof FinanceInputError ? (
          <Notice tone="danger" title="Check the inputs">{r.message}</Notice>
        ) : (
          <>
            <Panel className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="info">Indicative estimate</Badge>
                {r.eligible ? <Badge tone="success">Likely within typical limits</Badge> : <Badge tone="warn">Needs a closer look</Badge>}
              </div>
              <dl className="mt-4 grid gap-5 sm:grid-cols-3">
                <div className="sm:col-span-1">
                  <dt className="text-sm text-muted">Indicative loan amount</dt>
                  <dd className="num font-display text-4xl font-bold">{formatINRCompact(r.indicativeLoanAmount)}</dd>
                </div>
                <div><dt className="text-sm text-muted">Affordable EMI</dt><dd className="num text-lg font-semibold">{formatINR(r.affordableEmi)}</dd></div>
                <div><dt className="text-sm text-muted">You need</dt><dd className="num text-lg font-semibold">{formatINRCompact(r.loanNeeded)}</dd></div>
              </dl>
              <p className="mt-4 text-sm text-ink-soft">{LIMIT_TEXT[r.limitingFactor]}</p>
              {joint && !(solo instanceof FinanceInputError) && !(joint instanceof FinanceInputError) && (
                <p className="mt-2 text-sm text-ink-soft">
                  Alone, your income supports about <strong className="num">{formatINRCompact(solo.maxLoanByIncome)}</strong>; with the co-applicant, about <strong className="num">{formatINRCompact(joint.maxLoanByIncome)}</strong>.
                </p>
              )}
              {r.warnings.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {r.warnings.map((w) => <li key={w}><Notice tone="warn">{w}</Notice></li>)}
                </ul>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                <Button asChild><Link href="/apply">Start an application</Link></Button>
                <Button asChild variant="outline"><Link href={`/compare-home-loans?amount=${Math.round(r.indicativeLoanAmount || r.loanNeeded)}&years=${Math.round(r.effectiveTenureMonths / 12) || s.years}`}>Compare offers for this amount</Link></Button>
              </div>
            </Panel>

            <Panel className="overflow-hidden">
              <h2 className="border-b border-line px-5 py-3 text-lg">How we worked it out</h2>
              <table className="data-table">
                <tbody>
                  {r.steps.map((st) => (
                    <tr key={st.label}><td>{st.label}</td><td className="num text-right font-semibold">{typeof st.value === "number" ? formatINR(st.value) : st.value}</td></tr>
                  ))}
                </tbody>
              </table>
            </Panel>

            <Notice tone="info" title="What this is — and isn't">
              This is an affordability estimate using platform assumptions: EMIs capped at {DEFAULT_RULES.foirPercent}% of income, loans ending by age{" "}
              {DEFAULT_RULES.maxAgeAtMaturity.salaried} (salaried) or {DEFAULT_RULES.maxAgeAtMaturity.self_employed_business} (self-employed), and RBI&apos;s
              loan-to-value ceilings by loan size. It does not check your credit report, is not a pre-approval, and no lender has assessed it. Each lender applies its own policy.
            </Notice>
          </>
        )}
      </div>
    </div>
  );
}
