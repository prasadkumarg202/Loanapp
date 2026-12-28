"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  compareProducts,
  formatINR,
  formatINRCompact,
  type ComparableProduct,
  type EmploymentType,
  type LoanPurpose,
  type SortKey,
} from "@loanapp/finance";
import { Badge, Button, Notice, Panel, Select } from "@/components/ui";
import { EMPLOYMENT_TYPES, LOAN_PURPOSES, PURPOSE_GROUPS } from "@/lib/domain";
import { AMOUNT_PRESETS, NumField, TENURE_PRESETS } from "./fields";

const STATUS_BADGE = {
  illustrative: { tone: "warn", text: "Illustrative data" },
  unverified: { tone: "neutral", text: "Unverified" },
  verified: { tone: "success", text: "Verified" },
} as const;

export function CompareOffers({ products, initial }: { products: ComparableProduct[]; initial: { amount: number; years: number; purpose?: LoanPurpose; lowScore?: boolean } }) {
  const [amount, setAmount] = useState(initial.amount);
  const [years, setYears] = useState(initial.years);
  const [purpose, setPurpose] = useState<LoanPurpose>(initial.purpose ?? "purchase");
  const [lowScore, setLowScore] = useState(initial.lowScore ?? false);
  const [applicant, setApplicant] = useState<EmploymentType>("salaried");
  const [ratePoint, setRatePoint] = useState<"min" | "max">("min");
  const [sort, setSort] = useState<SortKey>("total_cost");
  const [showMisfits, setShowMisfits] = useState(false);

  const offers = useMemo(
    () =>
      amount >= 25_000 && years >= 1
        ? compareProducts(products, { loanAmount: amount, tenureMonths: years * 12, purpose, applicantType: applicant, ratePoint, gstOnFeesPercent: 18, lowCreditScoreOnly: lowScore }, sort)
        : [],
    [products, amount, years, purpose, applicant, ratePoint, sort, lowScore],
  );
  const fits = offers.filter((o) => o.fits);
  const misfits = offers.filter((o) => !o.fits);
  const anyIllustrative = products.some((p) => p.dataStatus !== "verified");

  return (
    <div className="space-y-6">
      {anyIllustrative && (
        <Notice tone="warn" title="Demonstration data">
          The lenders below are fictional and their rates are illustrative. They show how the comparison works; they are not real offers. Verified offers will appear here only once lenders authorise us to display them.
        </Notice>
      )}
      <Panel className="grid gap-5 p-5 md:grid-cols-2 lg:grid-cols-4">
        <NumField label="Loan amount" value={amount} onChange={setAmount} min={25_000} max={50_000_000} step={25_000} prefix="₹" hint={formatINRCompact(amount)}
          presets={purpose === "personal" || purpose === "msme_business" ? [{ label: "₹1 L", value: 100_000 }, { label: "₹3 L", value: 300_000 }, { label: "₹5 L", value: 500_000 }, { label: "₹10 L", value: 1_000_000 }] : AMOUNT_PRESETS} />
        <NumField label="Tenure" value={years} onChange={setYears} min={1} max={30} suffix="years" presets={TENURE_PRESETS} />
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="purpose" className="text-sm font-semibold">Loan purpose</label>
            <Select id="purpose" value={purpose} onChange={(e) => setPurpose(e.target.value as LoanPurpose)}>
              {PURPOSE_GROUPS.map((g) => (
                <optgroup key={g.key} label={g.label}>
                  {LOAN_PURPOSES.filter((p) => p.group === g.key).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </optgroup>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="applicant" className="text-sm font-semibold">Applicant type</label>
            <Select id="applicant" value={applicant} onChange={(e) => setApplicant(e.target.value as EmploymentType)}>
              {EMPLOYMENT_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </Select>
          </div>
        </div>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="ratepoint" className="text-sm font-semibold">Price each lender at</label>
            <Select id="ratepoint" value={ratePoint} onChange={(e) => setRatePoint(e.target.value as "min" | "max")}>
              <option value="min">Lowest published rate</option>
              <option value="max">Highest published rate</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sort" className="text-sm font-semibold">Sort by</label>
            <Select id="sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="total_cost">Total cost (interest + fees)</option>
              <option value="emi">Monthly EMI</option>
              <option value="fees">Upfront fees</option>
              <option value="rate">Interest rate</option>
            </Select>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={lowScore} onChange={(e) => setLowScore(e.target.checked)} className="mt-0.5 h-4 w-4 accent-blue" />
            <span>Only lenders that consider low or no credit scores</span>
          </label>
        </div>
      </Panel>

      <p className="text-sm text-muted">
        Assumptions used for every row: {formatINR(amount)} over {years} years, {ratePoint === "min" ? "lowest" : "highest"} end of each published rate range held constant for the full tenure, processing fee within the lender&apos;s stated minimum and maximum plus 18% GST, and disclosed flat fees. The rate you&apos;re offered depends on your profile; the lowest rate isn&apos;t always the cheapest loan once fees are counted.
      </p>

      {fits.length === 0 ? (
        <Panel className="p-8 text-center text-muted">No listed product matches this purpose, applicant type, amount and tenure. Try a different tenure or amount.</Panel>
      ) : (
        <Panel className="overflow-x-auto">
          <table className="data-table min-w-[820px]">
            <thead>
              <tr>
                <th>Lender and product</th>
                <th className="text-right">Rate used</th>
                <th className="text-right">EMI</th>
                <th className="text-right">Total interest</th>
                <th className="text-right">Fees</th>
                <th className="text-right">Total cost</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {fits.map((o, i) => (
                <tr key={o.product.productId}>
                  <td>
                    <p className="font-semibold">{o.product.lenderName}</p>
                    <p className="text-muted">{o.product.productName}, {o.product.rateType} rate</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge tone={STATUS_BADGE[o.product.dataStatus].tone}>{STATUS_BADGE[o.product.dataStatus].text}</Badge>
                      {i === 0 && sort === "total_cost" && <Badge tone="info">Lowest total cost here</Badge>}
                      {o.product.considersLowCreditScore && <Badge>Considers low scores</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {o.product.lastVerifiedOn ? `Checked ${o.product.lastVerifiedOn}` : "Not verified against a source"}
                      {o.product.sourceUrl ? <>. <a href={o.product.sourceUrl} target="_blank" rel="noopener noreferrer">source</a></> : null}
                    </p>
                  </td>
                  <td className="num text-right">{o.rateUsed.toFixed(2)}%<div className="text-xs text-muted">{o.product.rateMinPercent}–{o.product.rateMaxPercent}%</div></td>
                  <td className="num text-right font-semibold">{formatINR(o.emi)}</td>
                  <td className="num text-right">{formatINRCompact(o.totalInterest)}</td>
                  <td className="num text-right">{formatINR(o.fees)}</td>
                  <td className="num text-right font-semibold">{formatINRCompact(o.totalCost)}</td>
                  <td className="text-right">
                    <Button asChild size="sm" variant="outline"><Link href={`/apply?purpose=${purpose}&product=${o.product.productId}`}>Apply</Link></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {misfits.length > 0 && (
        <div>
          <button type="button" className="text-sm text-blue underline-offset-2 hover:underline" onClick={() => setShowMisfits((v) => !v)} aria-expanded={showMisfits}>
            {showMisfits ? "Hide" : "Show"} {misfits.length} product{misfits.length > 1 ? "s" : ""} that don&apos;t fit these inputs
          </button>
          {showMisfits && (
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
              {misfits.map((o) => (
                <li key={o.product.productId} className="px-4 py-3 text-sm">
                  <span className="font-semibold">{o.product.lenderName}</span> — {o.product.productName}: <span className="text-muted">{o.misfits.join("; ")}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
