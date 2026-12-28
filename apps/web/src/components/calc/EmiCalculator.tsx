"use client";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  buildSchedule,
  comparePrepayment,
  FinanceInputError,
  formatINR,
  formatINRCompact,
  formatTenure,
  scheduleToCsv,
  scheduleTotals,
  yearlySummary,
} from "@loanapp/finance";
import { Button, Notice, Panel } from "@/components/ui";
import { AMOUNT_PRESETS, NumField, SplitBar, TENURE_PRESETS, download } from "./fields";

export function EmiCalculator({ initial }: { initial: { amount: number; rate: number; years: number } }) {
  const [amount, setAmount] = useState(initial.amount);
  const [rate, setRate] = useState(initial.rate);
  const [years, setYears] = useState(initial.years);
  const [view, setView] = useState<"year" | "month">("year");
  const [prepay, setPrepay] = useState({ enabled: false, amount: 500_000, afterYear: 3 });

  const months = Math.round(years * 12);
  const calc = useMemo(() => {
    try {
      const rows = buildSchedule({ principal: amount, annualRatePercent: rate, tenureMonths: months });
      const totals = scheduleTotals(rows);
      const emi = rows[0]?.payment ?? 0;
      return { ok: true as const, rows, totals, emi, years: yearlySummary(rows) };
    } catch (e) {
      return { ok: false as const, error: e instanceof FinanceInputError ? e : null };
    }
  }, [amount, rate, months]);

  const prepayCalc = useMemo(() => {
    if (!prepay.enabled || !calc.ok) return null;
    try {
      return comparePrepayment(
        { principal: amount, annualRatePercent: rate, tenureMonths: months },
        [{ month: Math.min(prepay.afterYear * 12, months - 1), amount: prepay.amount }],
      );
    } catch {
      return null;
    }
  }, [prepay, calc.ok, amount, rate, months]);

  const err = (field: string) => (!calc.ok && calc.error?.field === field ? calc.error.message : null);

  return (
    <div className="grid gap-8 lg:grid-cols-[360px_1fr]">
      <Panel className="space-y-6 p-5 lg:sticky lg:top-24 lg:self-start">
        <NumField label="Loan amount" value={amount} onChange={setAmount} min={100_000} max={50_000_000} step={100_000} prefix="₹" hint={formatINRCompact(amount)} presets={AMOUNT_PRESETS} error={err("principal")} />
        <NumField label="Interest rate (% a year)" value={rate} onChange={setRate} min={0} max={20} step={0.05} suffix="%" decimals error={err("annualRatePercent")} />
        <NumField label="Tenure" value={years} onChange={setYears} min={1} max={30} suffix="years" presets={TENURE_PRESETS} error={err("tenureMonths")} />

        <fieldset className="space-y-3 border-t border-line pt-5">
          <legend className="sr-only">Prepayment</legend>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={prepay.enabled} onChange={(e) => setPrepay({ ...prepay, enabled: e.target.checked })} className="h-4 w-4 accent-blue" />
            Try a one-time prepayment
          </label>
          {prepay.enabled && (
            <>
              <NumField label="Prepayment amount" value={prepay.amount} onChange={(v) => setPrepay({ ...prepay, amount: v })} min={10_000} max={Math.max(amount, 10_000)} step={10_000} prefix="₹" />
              <NumField label="Paid after year" value={prepay.afterYear} onChange={(v) => setPrepay({ ...prepay, afterYear: Math.max(1, Math.round(v)) })} min={1} max={Math.max(1, years - 1)} suffix="year" presets={[1, 3, 5].map((y) => ({ label: `Year ${y}`, value: y }))} />
            </>
          )}
        </fieldset>
      </Panel>

      <div className="min-w-0 space-y-6" aria-live="polite">
        {!calc.ok ? (
          <Notice tone="danger" title="Check the inputs">{calc.error?.message ?? "Something in the inputs isn't valid."}</Notice>
        ) : (
          <>
            <Panel className="p-5">
              <dl className="grid gap-5 sm:grid-cols-4">
                <div className="sm:col-span-1">
                  <dt className="text-sm text-muted">Monthly EMI</dt>
                  <dd className="num font-display text-4xl font-bold">{formatINR(calc.emi)}</dd>
                </div>
                <div><dt className="text-sm text-muted">Principal</dt><dd className="num text-lg font-semibold">{formatINR(amount)}</dd></div>
                <div><dt className="text-sm text-muted">Total interest</dt><dd className="num text-lg font-semibold">{formatINR(calc.totals.interest)}</dd></div>
                <div><dt className="text-sm text-muted">Total repayment</dt><dd className="num text-lg font-semibold">{formatINR(calc.totals.payment)}</dd></div>
              </dl>
              <div className="mt-5"><SplitBar principal={amount} interest={calc.totals.interest} labels={["Principal", "Interest"]} /></div>
            </Panel>

            {prepayCalc && (
              <Panel className="overflow-hidden">
                <div className="border-b border-line px-5 py-3">
                  <h2 className="text-lg">With a {formatINRCompact(prepay.amount)} prepayment after year {prepay.afterYear}</h2>
                </div>
                <table className="data-table">
                  <thead><tr><th>Option</th><th className="text-right">Interest saved</th><th className="text-right">Loan ends</th><th className="text-right">EMI after prepayment</th></tr></thead>
                  <tbody>
                    <tr><td>Keep EMI, shorten tenure</td><td className="num text-right font-semibold text-teal-text">{formatINR(prepayCalc.reduceTenure.interestSaved)}</td><td className="num text-right">{formatTenure(prepayCalc.reduceTenure.months)} <span className="text-muted">({prepayCalc.reduceTenure.monthsSaved} months sooner)</span></td><td className="num text-right">{formatINR(calc.emi)}</td></tr>
                    <tr><td>Keep tenure, lower EMI</td><td className="num text-right font-semibold">{formatINR(prepayCalc.reduceEmi.interestSaved)}</td><td className="num text-right">{formatTenure(prepayCalc.reduceEmi.months)}</td><td className="num text-right">{formatINR(prepayCalc.reduceEmi.finalEmi)}</td></tr>
                  </tbody>
                </table>
                <p className="px-5 py-3 text-xs text-muted">Check your lender&apos;s prepayment terms. RBI rules generally bar foreclosure or prepayment charges on floating-rate home loans to individual borrowers; fixed-rate loans can carry charges.</p>
              </Panel>
            )}

            <Panel className="p-5">
              <h2 className="mb-4 text-lg">Principal and interest by year</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={calc.years} margin={{ left: 8, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#D9DFEA" vertical={false} />
                    <XAxis dataKey="year" tickLine={false} axisLine={{ stroke: "#B9C3D6" }} fontSize={12} />
                    <YAxis tickFormatter={(v: number) => formatINRCompact(v)} width={70} tickLine={false} axisLine={false} fontSize={12} />
                    <Tooltip formatter={(v) => formatINR(Number(v))} labelFormatter={(l) => `Year ${l}`} />
                    <Legend iconType="circle" />
                    <Bar dataKey="principal" name="Principal" stackId="a" fill="#0E2240" isAnimationActive={false} />
                    <Bar dataKey="interest" name="Interest" stackId="a" fill="#91A8E4" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
                <h2 className="text-lg">Amortization schedule</h2>
                <div className="flex gap-2">
                  <div role="group" aria-label="Schedule view" className="flex rounded-md border border-line p-0.5">
                    {(["year", "month"] as const).map((v) => (
                      <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="rounded px-3 py-1 text-sm aria-pressed:bg-ink aria-pressed:text-white">
                        {v === "year" ? "Yearly" : "Monthly"}
                      </button>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" onClick={() => download(`amortization-${amount}-${rate}-${months}m.csv`, scheduleToCsv(calc.rows))}>
                    Download CSV
                  </Button>
                </div>
              </div>
              <div className="max-h-[480px] overflow-auto" tabIndex={0} role="region" aria-label="Amortization schedule, scrollable">
                <table className="data-table">
                  <thead className="sticky top-0">
                    {view === "year" ? (
                      <tr><th>Year</th><th className="text-right">Paid</th><th className="text-right">Principal</th><th className="text-right">Interest</th><th className="text-right">Balance</th></tr>
                    ) : (
                      <tr><th>Month</th><th className="text-right">EMI</th><th className="text-right">Principal</th><th className="text-right">Interest</th><th className="text-right">Balance</th></tr>
                    )}
                  </thead>
                  <tbody className="num">
                    {view === "year"
                      ? calc.years.map((y) => (
                          <tr key={y.year}><td>{y.year}</td><td className="text-right">{formatINR(y.payment)}</td><td className="text-right">{formatINR(y.principal)}</td><td className="text-right">{formatINR(y.interest)}</td><td className="text-right">{formatINR(y.closing)}</td></tr>
                        ))
                      : calc.rows.map((r) => (
                          <tr key={r.month}><td>{r.month}</td><td className="text-right">{formatINR(r.payment, { paise: true })}</td><td className="text-right">{formatINR(r.principal, { paise: true })}</td><td className="text-right">{formatINR(r.interest, { paise: true })}</td><td className="text-right">{formatINR(r.closing, { paise: true })}</td></tr>
                        ))}
                  </tbody>
                </table>
              </div>
            </Panel>
            <p className="text-sm text-muted">
              This is an estimate using the standard reducing-balance formula with monthly rests, rounded to the paisa. A lender&apos;s actual schedule can differ: floating rates change, pre-EMI interest applies during staged disbursement, and fees and the first instalment date vary.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
