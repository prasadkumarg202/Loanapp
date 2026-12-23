"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { calculateEmi, formatINR, formatINRCompact, FinanceInputError } from "@loanapp/finance";
import type { Dictionary } from "@/lib/i18n";
import { NumField, SplitBar } from "./fields";

/** The homepage's live repayment sheet: property → loan → EMI, in one glance. */
export function HeroSheet({ t }: { t: Dictionary["calc"] & { title: string } }) {
  const [property, setProperty] = useState(7_500_000);
  const [down, setDown] = useState(1_500_000);
  const [rate, setRate] = useState(8.75);
  const [years, setYears] = useState(20);
  const loan = Math.max(0, property - down);

  const result = useMemo(() => {
    try {
      return { ok: true as const, r: calculateEmi({ principal: loan, annualRatePercent: rate, tenureMonths: Math.round(years * 12) }) };
    } catch (e) {
      return { ok: false as const, error: e instanceof FinanceInputError ? e.message : "Check the numbers" };
    }
  }, [loan, rate, years]);

  const downPct = property > 0 ? Math.round((down / property) * 100) : 0;

  return (
    <section aria-labelledby="sheet-title" className="rounded-lg border border-line bg-paper shadow-[var(--shadow-panel)]">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id="sheet-title" className="font-display text-base font-semibold">{t.title}</h2>
        <Link href={`/emi-calculator?amount=${loan}&rate=${rate}&years=${years}`} className="text-sm">Full schedule</Link>
      </div>
      <div className="grid gap-5 p-5 sm:grid-cols-2">
        <NumField label={t.propertyValue} value={property} onChange={setProperty} min={500_000} max={50_000_000} step={100_000} prefix="₹" hint={formatINRCompact(property)} />
        <NumField label={t.downPayment} value={down} onChange={(v) => setDown(Math.min(v, property))} min={0} max={Math.max(property, 1)} step={50_000} prefix="₹" hint={`${downPct}% of value`} />
        <NumField label={t.interestRate} value={rate} onChange={setRate} min={5} max={15} step={0.05} suffix="%" decimals />
        <NumField label={t.tenure} value={years} onChange={setYears} min={1} max={30} suffix={t.years} presets={[10, 15, 20, 25, 30].map((y) => ({ label: `${y}`, value: y }))} />
      </div>
      <div className="border-t border-line bg-canvas px-5 py-4" aria-live="polite">
        {result.ok ? (
          <>
            <dl className="grid grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-[1.5fr_1fr_1fr_1fr]">
              <div className="col-span-3 sm:col-span-1">
                <dt className="text-xs text-muted">{t.monthlyEmi}</dt>
                <dd className="num font-display text-3xl font-bold text-ink">{formatINR(result.r.emi)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t.loanAmount}</dt>
                <dd className="num font-semibold">{formatINRCompact(loan)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t.totalInterest}</dt>
                <dd className="num font-semibold">{formatINRCompact(result.r.totalInterest)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t.totalRepayment}</dt>
                <dd className="num font-semibold">{formatINRCompact(result.r.totalPayment)}</dd>
              </div>
            </dl>
            <div className="mt-4">
              <SplitBar principal={loan} interest={result.r.totalInterest} labels={[t.principal, t.interest]} />
            </div>
          </>
        ) : (
          <p className="text-sm text-red" role="alert">{loan <= 0 ? "Down payment covers the full price — no loan needed." : result.error}</p>
        )}
        <p className="mt-3 text-xs text-muted">{t.estimateNote}</p>
      </div>
    </section>
  );
}
