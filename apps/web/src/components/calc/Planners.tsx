"use client";
import { useMemo, useState } from "react";
import { FinanceInputError, formatINR, formatINRCompact, formatTenure, planDownPayment, planPropertyCost } from "@loanapp/finance";
import { Notice, Panel } from "@/components/ui";
import { NumField } from "./fields";

export function PropertyCostPlanner() {
  const [s, set] = useState({ value: 6_000_000, stamp: 5, reg: 1, gst: 0, brokerage: 1, other: 75_000, interiors: 300_000, loan: 4_800_000, loanFees: 0.5 });
  const u = <K extends keyof typeof s>(k: K) => (v: number) => set((p) => ({ ...p, [k]: v }));
  const r = useMemo(() => {
    try {
      return planPropertyCost({ agreementValue: s.value, stampDutyPercent: s.stamp, registrationPercent: s.reg, gstPercent: s.gst, brokeragePercent: s.brokerage, otherCharges: s.other, interiorsAndMoving: s.interiors, loanAmount: s.loan, loanFeesPercent: s.loanFees });
    } catch (e) {
      return e as FinanceInputError;
    }
  }, [s]);
  return (
    <div className="grid gap-8 lg:grid-cols-[380px_1fr]">
      <Panel className="space-y-5 p-5">
        <NumField label="Agreement value" value={s.value} onChange={u("value")} min={500_000} max={50_000_000} step={100_000} prefix="₹" hint={formatINRCompact(s.value)} />
        <NumField label="Stamp duty" value={s.stamp} onChange={u("stamp")} min={0} max={10} step={0.5} suffix="%" decimals hint="Check your state's rate" />
        <NumField label="Registration" value={s.reg} onChange={u("reg")} min={0} max={3} step={0.1} suffix="%" decimals />
        <NumField label="GST" value={s.gst} onChange={u("gst")} min={0} max={12} step={1} suffix="%" decimals hint="Under-construction only" presets={[{ label: "Ready (0%)", value: 0 }, { label: "Affordable (1%)", value: 1 }, { label: "Other (5%)", value: 5 }]} />
        <NumField label="Brokerage" value={s.brokerage} onChange={u("brokerage")} min={0} max={3} step={0.25} suffix="%" decimals />
        <NumField label="Society, parking, legal and other" value={s.other} onChange={u("other")} min={0} max={2_000_000} step={5_000} prefix="₹" />
        <NumField label="Interiors and moving" value={s.interiors} onChange={u("interiors")} min={0} max={5_000_000} step={10_000} prefix="₹" />
        <NumField label="Expected loan" value={s.loan} onChange={u("loan")} min={0} max={s.value} step={100_000} prefix="₹" hint={formatINRCompact(s.loan)} />
      </Panel>
      <div className="min-w-0 space-y-6">
        {r instanceof FinanceInputError ? <Notice tone="danger">{r.message}</Notice> : (
          <>
            <Panel className="p-5">
              <dl className="grid gap-5 sm:grid-cols-3">
                <div><dt className="text-sm text-muted">Cash you&apos;ll need</dt><dd className="num font-display text-4xl font-bold">{formatINRCompact(r.cashNeeded)}</dd></div>
                <div><dt className="text-sm text-muted">All-in cost</dt><dd className="num text-lg font-semibold">{formatINR(r.totalCost)}</dd></div>
                <div><dt className="text-sm text-muted">Loan covers</dt><dd className="num text-lg font-semibold">{r.loanToCostPercent}% of the total</dd></div>
              </dl>
            </Panel>
            <Panel className="overflow-hidden">
              <table className="data-table"><tbody className="num">
                {r.lines.map((l) => <tr key={l.label}><td>{l.label}</td><td className="text-right">{formatINR(l.amount)}</td></tr>)}
                <tr><td className="font-semibold">Total</td><td className="text-right font-semibold">{formatINR(r.totalCost)}</td></tr>
              </tbody></table>
            </Panel>
            <Notice tone="info">Lenders lend against the property&apos;s value, not against stamp duty, registration or interiors — plan to pay these from savings. Stamp duty and registration differ by state and sometimes by buyer; confirm locally.</Notice>
          </>
        )}
      </div>
    </div>
  );
}

export function DownPaymentPlanner() {
  const [s, set] = useState({ target: 1_500_000, saved: 300_000, monthly: 40_000, ret: 6 });
  const u = <K extends keyof typeof s>(k: K) => (v: number) => set((p) => ({ ...p, [k]: v }));
  const r = useMemo(() => {
    try {
      return planDownPayment({ targetAmount: s.target, currentSavings: s.saved, monthlySaving: s.monthly, expectedAnnualReturnPercent: s.ret });
    } catch (e) {
      return e as FinanceInputError;
    }
  }, [s]);
  return (
    <div className="grid gap-8 lg:grid-cols-[380px_1fr]">
      <Panel className="space-y-5 p-5">
        <NumField label="Down payment goal" value={s.target} onChange={u("target")} min={100_000} max={20_000_000} step={50_000} prefix="₹" hint={formatINRCompact(s.target)} />
        <NumField label="Saved so far" value={s.saved} onChange={u("saved")} min={0} max={20_000_000} step={10_000} prefix="₹" />
        <NumField label="Monthly saving" value={s.monthly} onChange={u("monthly")} min={0} max={1_000_000} step={1_000} prefix="₹" />
        <NumField label="Expected return on savings" value={s.ret} onChange={u("ret")} min={0} max={12} step={0.25} suffix="%" decimals hint="Before tax" />
      </Panel>
      <div className="min-w-0 space-y-6">
        {r instanceof FinanceInputError ? <Notice tone="danger">{r.message}</Notice> : (
          <>
            <Panel className="p-5">
              <p className="text-sm text-muted">At this pace you reach your goal in</p>
              <p className="num font-display text-4xl font-bold">{r.monthsToTarget === null ? "more than 30 years" : r.monthsToTarget === 0 ? "— you're there" : formatTenure(r.monthsToTarget)}</p>
            </Panel>
            <Panel className="overflow-hidden">
              <h2 className="border-b border-line px-5 py-3 text-lg">To reach it sooner, save each month</h2>
              <table className="data-table"><tbody className="num">
                {r.requiredMonthlyFor.map((x) => <tr key={x.months}><td>In {formatTenure(x.months)}</td><td className="text-right">{formatINR(x.monthly)}</td></tr>)}
              </tbody></table>
            </Panel>
            <Notice tone="info">Returns are assumed, not promised. Money you&apos;ll need within a few years is usually kept in low-risk deposits.</Notice>
          </>
        )}
      </div>
    </div>
  );
}
