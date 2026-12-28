"use client";
import { useState } from "react";
import { calculateBalanceTransfer, FinanceInputError, formatINR, formatINRCompact } from "@loanapp/finance";
import { Badge, Notice, Panel } from "@/components/ui";
import { NumField } from "./fields";

export function BalanceTransferCalculator() {
  const [s, set] = useState({ outstanding: 4_000_000, current: 9.5, remainingYears: 15, next: 8.75, feePct: 0.5, other: 15_000, foreclosure: 0 });
  const u = <K extends keyof typeof s>(k: K) => (v: number) => set((p) => ({ ...p, [k]: v }));

  const r = (() => {
    try {
      return calculateBalanceTransfer({
        outstandingPrincipal: s.outstanding,
        currentRatePercent: s.current,
        remainingMonths: Math.round(s.remainingYears * 12),
        newRatePercent: s.next,
        costs: { processingFeePercent: s.feePct, otherFees: s.other, foreclosureCharge: s.foreclosure, gstOnFeesPercent: 18 },
      });
    } catch (e) {
      return e instanceof FinanceInputError ? e : new FinanceInputError("_", "Check the inputs");
    }
  })();

  return (
    <div className="grid gap-8 lg:grid-cols-[380px_1fr]">
      <Panel className="space-y-5 p-5">
        <NumField label="Outstanding principal" value={s.outstanding} onChange={u("outstanding")} min={100_000} max={50_000_000} step={50_000} prefix="₹" hint={formatINRCompact(s.outstanding)} />
        <NumField label="Current interest rate" value={s.current} onChange={u("current")} min={5} max={18} step={0.05} suffix="%" decimals />
        <NumField label="Remaining tenure" value={s.remainingYears} onChange={u("remainingYears")} min={1} max={30} suffix="years" />
        <NumField label="New lender's rate" value={s.next} onChange={u("next")} min={5} max={18} step={0.05} suffix="%" decimals />
        <fieldset className="space-y-5 border-t border-line pt-5">
          <legend className="mb-1 text-sm font-semibold">Cost of switching</legend>
          <NumField label="Processing fee" value={s.feePct} onChange={u("feePct")} min={0} max={3} step={0.05} suffix="%" decimals hint="GST of 18% added" />
          <NumField label="Legal, valuation and other fees" value={s.other} onChange={u("other")} min={0} max={500_000} step={1_000} prefix="₹" />
          <NumField label="Foreclosure charge at current lender" value={s.foreclosure} onChange={u("foreclosure")} min={0} max={500_000} step={1_000} prefix="₹" hint="Often nil on floating rate" />
        </fieldset>
      </Panel>

      <div className="min-w-0 space-y-6" aria-live="polite">
        {r instanceof FinanceInputError ? (
          <Notice tone="danger" title="Check the inputs">{r.message}</Notice>
        ) : (
          <>
            <Panel className="p-5">
              {r.worthConsidering ? <Badge tone="success">Saves money at these numbers</Badge> : <Badge tone="warn">Doesn&apos;t pay off at these numbers</Badge>}
              <dl className="mt-4 grid gap-5 sm:grid-cols-3">
                <div><dt className="text-sm text-muted">Net saving after costs</dt><dd className={`num font-display text-4xl font-bold ${r.netSaving > 0 ? "text-teal-text" : "text-red"}`}>{formatINR(r.netSaving)}</dd></div>
                <div><dt className="text-sm text-muted">Costs recovered in</dt><dd className="num text-lg font-semibold">{r.breakEvenMonth === null ? "Never within tenure" : `${r.breakEvenMonth} months`}</dd></div>
                <div><dt className="text-sm text-muted">EMI change</dt><dd className="num text-lg font-semibold">{r.monthlyEmiChange <= 0 ? "−" : "+"}{formatINR(Math.abs(r.monthlyEmiChange))} / month</dd></div>
              </dl>
            </Panel>
            <Panel className="overflow-hidden">
              <table className="data-table">
                <thead><tr><th></th><th className="text-right">Stay</th><th className="text-right">Switch</th></tr></thead>
                <tbody className="num">
                  <tr><td>EMI</td><td className="text-right">{formatINR(r.currentEmi)}</td><td className="text-right">{formatINR(r.newEmi)}</td></tr>
                  <tr><td>Interest over remaining tenure</td><td className="text-right">{formatINR(r.currentRemainingInterest)}</td><td className="text-right">{formatINR(r.newTotalInterest)}</td></tr>
                  <tr><td>One-time switching cost</td><td className="text-right">—</td><td className="text-right">{formatINR(r.totalTransferCost)}</td></tr>
                  <tr><td className="font-semibold">Interest + costs</td><td className="text-right font-semibold">{formatINR(r.currentRemainingInterest)}</td><td className="text-right font-semibold">{formatINR(r.newTotalInterest + r.totalTransferCost)}</td></tr>
                </tbody>
              </table>
            </Panel>
            {r.notes.map((n) => <Notice key={n} tone="warn">{n}</Notice>)}
            <Notice tone="info" title="Before you switch">
              Ask your current lender for a rate reset first — many offer one for a fee, which can beat a transfer. Confirm the new lender&apos;s spread over its benchmark, since floating rates move after the switch.
            </Notice>
          </>
        )}
      </div>
    </div>
  );
}
