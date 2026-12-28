"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { formatINRCompact } from "@loanapp/finance";
import type { StepState } from "@/app/actions/apply";
import { Button, Field, Input, MoneyInput, Notice, Select } from "@/components/ui";
import { CREDIT_CONCERNS, CREDIT_SCORE_BANDS, EMPLOYMENT_TYPES, INDIAN_STATES, LOAN_PURPOSES, PURPOSE_GROUPS, lowScoreProfile } from "@/lib/domain";
import { LOAN_USES } from "@/lib/validation";
import { prevStep, type StepKey } from "@/lib/wizard";

type Action = (s: StepState, f: FormData) => Promise<StepState>;

function useStep(action: Action) {
  const [state, formAction, pending] = useActionState<StepState, FormData>(action, {});
  const err = (k: string) => state.errors?.[k];
  const a11y = (k: string) => ({ "aria-invalid": err(k) ? true : undefined, "aria-describedby": err(k) ? `${k}-error` : undefined });
  return { state, formAction, pending, err, a11y };
}

function Footer({ appId, step, pending, message, label = "Save and continue" }: { appId: string; step: StepKey; pending: boolean; message?: string; label?: string }) {
  return (
    <div className="space-y-4 border-t border-line pt-6">
      {message && <Notice tone="danger">{message}</Notice>}
      <div className="flex items-center justify-between gap-3">
        {step === "basic" ? <span /> : <Button asChild variant="ghost"><Link href={`/apply/${appId}/${prevStep(step)}`}>Back</Link></Button>}
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Saving…" : label}</Button>
      </div>
    </div>
  );
}

/** Date input with quick year presets — native picker plus typed entry. */
function DateOfBirth({ id, name, defaultValue, error, a11y }: { id: string; name: string; defaultValue?: string; error?: string; a11y: object }) {
  const [v, setV] = useState(defaultValue ?? "");
  const thisYear = new Date().getFullYear();
  const max = `${thisYear - 18}-12-31`;
  return (
    <Field label="Date of birth" htmlFor={id} error={error} hint="As on your ID document">
      <Input id={id} name={name} type="date" value={v} onChange={(e) => setV(e.target.value)} max={max} min={`${thisYear - 80}-01-01`} {...a11y} required />
      <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Jump to a birth year">
        {[25, 30, 35, 40, 45, 50].map((age) => (
          <button key={age} type="button" onClick={() => setV(`${thisYear - age}-01-01`)} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-soft hover:border-blue hover:text-blue">
            Born {thisYear - age}
          </button>
        ))}
      </div>
    </Field>
  );
}

/* ---------------------------------------------------------------- Step 2 */
export function BasicForm({ appId, action, d }: { appId: string; action: Action; d: Record<string, string> }) {
  const { state, formAction, pending, err, a11y } = useStep(action);
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field label="Full name" htmlFor="fullName" error={err("fullName")} hint="As it appears on your PAN card">
        <Input id="fullName" name="fullName" autoComplete="name" defaultValue={d.fullName} {...a11y("fullName")} required />
      </Field>
      <DateOfBirth id="dateOfBirth" name="dateOfBirth" defaultValue={d.dateOfBirth} error={err("dateOfBirth")} a11y={a11y("dateOfBirth")} />
      <Field label="Email (optional)" htmlFor="email" error={err("email")} hint="For application updates. We never put financial details in emails.">
        <Input id="email" name="email" type="email" autoComplete="email" defaultValue={d.email} {...a11y("email")} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Where do you live?</legend>
        <div className="flex gap-6">
          {[["resident", "In India"], ["nri", "Outside India (NRI)"]].map(([v, l]) => (
            <label key={v} className="flex items-center gap-2"><input type="radio" name="residentialStatus" value={v} defaultChecked={(d.residentialStatus || "resident") === v} className="h-4 w-4 accent-blue" />{l}</label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="City" htmlFor="city" error={err("city")} hint="Your current city, or your city in India if NRI">
          <Input id="city" name="city" autoComplete="address-level2" defaultValue={d.city} {...a11y("city")} required />
        </Field>
        <Field label="State" htmlFor="state" error={err("state")}>
          <Select id="state" name="state" defaultValue={d.state ?? ""} {...a11y("state")} required>
            <option value="" disabled>Choose a state</option>
            {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="PIN code (optional)" htmlFor="pincode" error={err("pincode")} className="sm:max-w-[200px]">
        <Input id="pincode" name="pincode" inputMode="numeric" maxLength={6} autoComplete="postal-code" defaultValue={d.pincode} {...a11y("pincode")} />
      </Field>
      <Footer appId={appId} step="basic" pending={pending} message={state.message} />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 3 */
export function IncomeForm({ appId, action, d }: { appId: string; action: Action; d: Record<string, string> }) {
  const { state, formAction, pending, err, a11y } = useStep(action);
  const [emp, setEmp] = useState(d.employmentType || "salaried");
  const selfEmployed = emp.startsWith("self_employed");
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field label="How do you earn?" htmlFor="employmentType" error={err("employmentType")}>
        <Select id="employmentType" name="employmentType" value={emp} onChange={(e) => setEmp(e.target.value)}>
          {EMPLOYMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </Select>
      </Field>
      <Field label={selfEmployed ? "Business or practice name" : "Employer"} htmlFor="employerOrBusiness" error={err("employerOrBusiness")}>
        <Input id="employerOrBusiness" name="employerOrBusiness" defaultValue={d.employerOrBusiness} autoComplete="organization" {...a11y("employerOrBusiness")} required />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={selfEmployed ? "Average monthly income (from ITR)" : "Monthly take-home salary"} htmlFor="monthlyNetIncome" error={err("monthlyNetIncome")} hint={selfEmployed ? "Annual income on your latest ITR ÷ 12" : "After tax and deductions"}>
          <MoneyInput id="monthlyNetIncome" name="monthlyNetIncome" defaultValue={d.monthlyNetIncome} {...a11y("monthlyNetIncome")} required />
        </Field>
        <Field label="Other monthly income" htmlFor="otherMonthlyIncome" error={err("otherMonthlyIncome")} hint="Rent, interest — leave 0 if none">
          <MoneyInput id="otherMonthlyIncome" name="otherMonthlyIncome" defaultValue={d.otherMonthlyIncome || "0"} {...a11y("otherMonthlyIncome")} />
        </Field>
      </div>
      <Field label={selfEmployed ? "Years in this business" : "Years with current employer"} htmlFor="yearsInCurrentWork" error={err("yearsInCurrentWork")} className="sm:max-w-[200px]">
        <Input id="yearsInCurrentWork" name="yearsInCurrentWork" inputMode="decimal" defaultValue={d.yearsInCurrentWork || ""} {...a11y("yearsInCurrentWork")} required />
      </Field>
      <Footer appId={appId} step="income" pending={pending} message={state.message} />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 4 */
const LIABILITY_TYPES = [
  ["home_loan", "Home loan"], ["car_loan", "Car loan"], ["personal_loan", "Personal loan"], ["credit_card", "Credit card EMI"],
  ["education_loan", "Education loan"], ["business_loan", "Business loan"], ["other", "Other"],
] as const;

export function LiabilitiesForm({ appId, action, items }: { appId: string; action: Action; items: { liabilityType: string; lenderName: string; monthlyEmi: string; outstandingAmount: string }[] }) {
  const { state, formAction, pending, err } = useStep(action);
  const [rows, setRows] = useState(items.map((r, i) => ({ ...r, key: i })));
  const [nextKey, setNextKey] = useState(items.length);
  const total = rows.reduce((s, r) => s + (Number(r.monthlyEmi.replace(/[^\d.]/g, "")) || 0), 0);
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <p className="text-ink-soft">List every loan or card EMI you pay today. Lenders will see them in your credit report anyway, and leaving one out can delay your application.</p>
      <input type="hidden" name="count" value={rows.length} />
      {rows.length === 0 ? (
        <Notice tone="info">No existing loans listed. If you have none, just continue.</Notice>
      ) : (
        <ul className="space-y-4">
          {rows.map((r, i) => (
            <li key={r.key} className="rounded-lg border border-line p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Type" htmlFor={`lt${r.key}`}>
                  <Select id={`lt${r.key}`} name={`items.${i}.liabilityType`} defaultValue={r.liabilityType}>
                    {LIABILITY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                </Field>
                <Field label="Lender (optional)" htmlFor={`ln${r.key}`}>
                  <Input id={`ln${r.key}`} name={`items.${i}.lenderName`} defaultValue={r.lenderName} />
                </Field>
                <Field label="Monthly EMI" htmlFor={`le${r.key}`} error={err(`items.${i}.monthlyEmi`)}>
                  <MoneyInput id={`le${r.key}`} name={`items.${i}.monthlyEmi`} defaultValue={r.monthlyEmi} onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, monthlyEmi: e.target.value } : x)))} required />
                </Field>
                <Field label="Outstanding amount" htmlFor={`lo${r.key}`} error={err(`items.${i}.outstandingAmount`)}>
                  <MoneyInput id={`lo${r.key}`} name={`items.${i}.outstandingAmount`} defaultValue={r.outstandingAmount} />
                </Field>
              </div>
              <Button type="button" variant="link" size="sm" className="mt-2 text-red" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>Remove this loan</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" disabled={rows.length >= 15} onClick={() => { setRows([...rows, { key: nextKey, liabilityType: "personal_loan", lenderName: "", monthlyEmi: "", outstandingAmount: "" }]); setNextKey(nextKey + 1); }}>
          Add a loan or card EMI
        </Button>
        {total > 0 && <p className="num text-sm text-muted">Total EMIs: ₹{total.toLocaleString("en-IN")} a month</p>}
      </div>
      <Footer appId={appId} step="liabilities" pending={pending} message={state.message} label={rows.length ? "Save and continue" : "I have no existing loans"} />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 5 */
const SHORT_TERM = ["personal", "msme_business"];

export function LoanForm({
  appId,
  action,
  d,
  products,
}: {
  appId: string;
  action: Action;
  d: { loanPurpose?: string; requestedAmount?: string; tenureMonths?: string; preferredProductId?: string; creditScoreBand?: string; creditConcerns?: string[] };
  products: { id: string; label: string; purposes: string[]; illustrative: boolean; lowScore: boolean }[];
}) {
  const { state, formAction, pending, err, a11y } = useStep(action);
  const [purpose, setPurpose] = useState(d.loanPurpose || "purchase");
  const [amount, setAmount] = useState(d.requestedAmount || "");
  const initialMonths = Number(d.tenureMonths || 0);
  const [months, setMonths] = useState(initialMonths || (SHORT_TERM.includes(d.loanPurpose ?? "") ? 36 : 240));
  const [band, setBand] = useState(d.creditScoreBand ?? "");
  const [concerns, setConcerns] = useState<string[]>(d.creditConcerns ?? []);
  const short = SHORT_TERM.includes(purpose);
  const unit = short ? "months" : "years";
  const shown = short ? months : Math.round(months / 12);
  const presets = short ? [12, 24, 36, 48, 60] : [10, 15, 20, 25, 30];
  const options = products.filter((p) => p.purposes.includes(purpose));
  const low = lowScoreProfile(band, concerns);
  const amt = Number(amount.replace(/\D/g, ""));
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field label="What is the loan for?" htmlFor="loanPurpose" error={err("loanPurpose")}>
        <Select id="loanPurpose" name="loanPurpose" value={purpose} onChange={(e) => {
          const next = e.target.value;
          setPurpose(next);
          if (SHORT_TERM.includes(next) && months > 84) setMonths(36);
          if (!SHORT_TERM.includes(next) && months < 60) setMonths(120);
        }}>
          {PURPOSE_GROUPS.map((g) => (
            <optgroup key={g.key} label={g.label}>
              {LOAN_PURPOSES.filter((p) => p.group === g.key).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </optgroup>
          ))}
        </Select>
      </Field>
      <Field label="Loan amount you need" htmlFor="requestedAmount" error={err("requestedAmount")} hint={amt > 0 ? formatINRCompact(amt) : "Not sure? Use the eligibility estimate first."}>
        <MoneyInput id="requestedAmount" name="requestedAmount" value={amount} onChange={(e) => setAmount(e.target.value)} {...a11y("requestedAmount")} required />
      </Field>
      <input type="hidden" name="tenureUnit" value={unit} />
      <Field label={`Tenure (${unit})`} htmlFor="tenure" error={err("tenureMonths")}>
        <Input id="tenure" name="tenure" inputMode="numeric" value={shown || ""} onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, "")) || 0;
          setMonths(short ? n : n * 12);
        }} className="max-w-[120px]" {...a11y("tenureMonths")} required />
        <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Tenure presets">
          {presets.map((v) => (
            <button key={v} type="button" aria-pressed={shown === v} onClick={() => setMonths(short ? v : v * 12)} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-soft aria-pressed:border-blue aria-pressed:bg-sky aria-pressed:text-blue-dark">
              {short ? `${v} months` : `${v} years`}
            </button>
          ))}
        </div>
      </Field>

      <fieldset className="space-y-3 rounded-lg border border-line p-4">
        <legend className="px-1 font-semibold">Your credit history</legend>
        <p className="text-sm text-muted">Tell us what you know. We don&apos;t check your credit report here, and a low score doesn&apos;t stop you applying — it helps us point you to lenders who consider it.</p>
        <div role="radiogroup" aria-label="Credit score" className="grid gap-2 sm:grid-cols-2">
          {CREDIT_SCORE_BANDS.map((b) => (
            <label key={b.value} className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm has-[:checked]:border-blue has-[:checked]:bg-sky">
              <input type="radio" name="creditScoreBand" value={b.value} checked={band === b.value} onChange={() => setBand(b.value)} className="h-4 w-4 accent-blue" />
              {b.label}
            </label>
          ))}
        </div>
        {err("creditScoreBand") && <p className="text-sm text-red" role="alert">Choose the option closest to your score</p>}
        <fieldset className="space-y-1.5 pt-2">
          <legend className="text-sm font-semibold">Anything in your credit history we should know? (optional)</legend>
          {CREDIT_CONCERNS.map((c) => (
            <label key={c.value} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="creditConcerns" value={c.value} checked={concerns.includes(c.value)} onChange={(e) => setConcerns(e.target.checked ? [...concerns, c.value] : concerns.filter((x) => x !== c.value))} className="h-4 w-4 accent-blue" />
              {c.label}
            </label>
          ))}
        </fieldset>
        {low && (
          <Notice tone="info" title="You can still apply">
            Some lenders consider lower scores, often with a co-applicant, security or a smaller amount. Products marked &quot;considers low scores&quot; below are a better fit. <Link href="/low-credit-score-loans">What helps with a low score</Link>
          </Notice>
        )}
        {concerns.includes("report_error") && (
          <Notice tone="info">You can dispute a mistake directly with the credit bureau for free. Our guide explains how.</Notice>
        )}
      </fieldset>

      <Field label="Preferred lender product (optional)" htmlFor="preferredProductId" error={err("preferredProductId")} hint="Leave as 'Decide later' to choose after verification.">
        <Select id="preferredProductId" name="preferredProductId" defaultValue={d.preferredProductId ?? ""}>
          <option value="">Decide later</option>
          {options.map((p) => <option key={p.id} value={p.id}>{p.label}{p.lowScore ? " — considers low scores" : ""}{p.illustrative ? " (demo data)" : ""}</option>)}
        </Select>
      </Field>
      <Footer appId={appId} step="loan" pending={pending} message={state.message} />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 6 (home, plot, land, property-backed) */
const PROPERTY_TYPES = [["apartment", "Apartment / flat"], ["independent_house", "Independent house"], ["villa", "Villa"], ["plot", "Plot"], ["commercial", "Commercial"], ["other", "Other"]] as const;

export function PropertyForm({ appId, action, d, purpose }: { appId: string; action: Action; d: Record<string, string>; purpose: string }) {
  const { state, formAction, pending, err, a11y } = useStep(action);
  const plot = purpose === "plot_purchase";
  const land = purpose === "agricultural_land";
  const lap = purpose === "loan_against_property";
  const [identified, setIdentified] = useState(lap ? "yes" : d.propertyIdentified || "yes");
  const noun = land ? "land" : plot ? "plot" : "property";
  return (
    <form action={formAction} className="space-y-5" noValidate>
      {lap ? (
        <>
          <input type="hidden" name="propertyIdentified" value="yes" />
          <p className="text-ink-soft">Tell us about the property you&apos;ll offer as security. It must be in your name or a co-applicant&apos;s.</p>
        </>
      ) : (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Have you chosen the {noun}?</legend>
          <div className="flex gap-6">
            {[["yes", "Yes"], ["no", "Not yet"]].map(([v, l]) => (
              <label key={v} className="flex items-center gap-2"><input type="radio" name="propertyIdentified" value={v} checked={identified === v} onChange={() => setIdentified(v!)} className="h-4 w-4 accent-blue" />{l}</label>
            ))}
          </div>
        </fieldset>
      )}
      {identified === "yes" ? (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            {plot || land ? (
              <>
                <input type="hidden" name="propertyType" value={land ? "agricultural_land" : "plot"} />
                <input type="hidden" name="constructionStage" value="plot_only" />
              </>
            ) : (
              <>
                <Field label="Property type" htmlFor="propertyType" error={err("propertyType")}>
                  <Select id="propertyType" name="propertyType" defaultValue={d.propertyType || "apartment"} {...a11y("propertyType")}>
                    {PROPERTY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                </Field>
                <Field label="Stage" htmlFor="constructionStage">
                  <Select id="constructionStage" name="constructionStage" defaultValue={d.constructionStage || (lap ? "existing_home" : "ready")}>
                    {[["ready", "Ready to move"], ["under_construction", "Under construction"], ["plot_only", "Plot only"], ["existing_home", "Already owned"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                </Field>
              </>
            )}
            {lap ? (
              <input type="hidden" name="sellerType" value="not_applicable" />
            ) : (
              <Field label="Buying from" htmlFor="sellerType">
                <Select id="sellerType" name="sellerType" defaultValue={d.sellerType || (plot || land ? "resale" : "builder")}>
                  {[["builder", "Builder / developer"], ["resale", "Individual owner"], ["development_authority", "Development authority"], ...(plot || land ? [] : [["self_construction", "Self-construction"]])].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
              </Field>
            )}
            <Field label={land ? "Village or town" : "City"} htmlFor="pcity" error={err("city")}>
              <Input id="pcity" name="city" defaultValue={d.city} {...a11y("city")} />
            </Field>
            <Field label="State" htmlFor="pstate" error={err("state")}>
              <Select id="pstate" name="state" defaultValue={d.state ?? ""}>
                <option value="">Choose a state</option>
                {INDIAN_STATES.map((st) => <option key={st}>{st}</option>)}
              </Select>
            </Field>
            <Field label="PIN code (optional)" htmlFor="ppincode" error={err("pincode")}>
              <Input id="ppincode" name="pincode" inputMode="numeric" maxLength={6} defaultValue={d.pincode} {...a11y("pincode")} />
            </Field>
            {land && (
              <Field label="Land area (acres)" htmlFor="landAreaAcres" error={err("landAreaAcres")} hint="1 hectare = 2.47 acres. Convert from guntas, cents or bighas if your records use them.">
                <Input id="landAreaAcres" name="landAreaAcres" inputMode="decimal" defaultValue={d.landAreaAcres} {...a11y("landAreaAcres")} />
              </Field>
            )}
          </div>
          <Field label={lap ? "Current market value" : land ? "Agreed price of the land" : plot ? "Agreed price of the plot" : "Property value or agreement price"} htmlFor="estimatedValue" error={err("estimatedValue")}>
            <MoneyInput id="estimatedValue" name="estimatedValue" defaultValue={d.estimatedValue} {...a11y("estimatedValue")} />
          </Field>
        </>
      ) : (
        <Notice tone="info">That&apos;s fine — you can still apply. Lenders often give an in-principle view first; {noun} documents are checked once you&apos;ve chosen one.</Notice>
      )}
      {land && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Are you, or is a co-applicant, an agriculturist under your state&apos;s land laws?</legend>
          <div className="flex gap-6">
            {[["yes", "Yes"], ["no", "No"], ["", "Not sure"]].map(([v, l]) => (
              <label key={l} className="flex items-center gap-2"><input type="radio" name="applicantIsAgriculturist" value={v} defaultChecked={(d.applicantIsAgriculturist ?? "") === v} className="h-4 w-4 accent-blue" />{l}</label>
            ))}
          </div>
          <p className="text-sm text-muted">Several states only let agriculturists buy farm land. Check with a local lawyer or the revenue office before paying an advance.</p>
        </fieldset>
      )}
      {lap ? (
        <input type="hidden" name="downPayment" value="0" />
      ) : (
        <Field label="Your own contribution" htmlFor="downPayment" error={err("downPayment")} hint="What you'll pay from savings, excluding stamp duty and registration">
          <MoneyInput id="downPayment" name="downPayment" defaultValue={d.downPayment || "0"} {...a11y("downPayment")} />
        </Field>
      )}
      <Footer appId={appId} step="property" pending={pending} message={state.message} />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 6 (personal) */
export function LoanUseForm({ appId, action, value }: { appId: string; action: Action; value: string }) {
  const { state, formAction, pending, err } = useStep(action);
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">What will you use the money for?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {LOAN_USES.map(([v, l]) => (
            <label key={v} className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm has-[:checked]:border-blue has-[:checked]:bg-sky">
              <input type="radio" name="loanUse" value={v} defaultChecked={value === v} className="h-4 w-4 accent-blue" />{l}
            </label>
          ))}
        </div>
        {err("loanUse") && <p className="text-sm text-red" role="alert">{err("loanUse")}</p>}
      </fieldset>
      <Notice tone="info">Personal loans are unsecured, so lenders rely on your income and credit history. If you&apos;re consolidating card debt, compare the new EMI with what you pay today.</Notice>
      <Footer appId={appId} step="property" pending={pending} message={state.message} />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 6 (MSME) */
export function BusinessForm({ appId, action, d }: { appId: string; action: Action; d: Record<string, string> }) {
  const { state, formAction, pending, err, a11y } = useStep(action);
  const yn = (name: string, legend: string, hint?: string) => (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-semibold">{legend}</legend>
      <div className="flex gap-6">
        {[["yes", "Yes"], ["no", "No"]].map(([v, l]) => (
          <label key={v} className="flex items-center gap-2"><input type="radio" name={name} value={v} defaultChecked={(d[name] ?? "no") === v} className="h-4 w-4 accent-blue" />{l}</label>
        ))}
      </div>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </fieldset>
  );
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field label="Business name" htmlFor="businessName" error={err("businessName")}>
        <Input id="businessName" name="businessName" defaultValue={d.businessName} autoComplete="organization" {...a11y("businessName")} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Type of business" htmlFor="constitution">
          <Select id="constitution" name="constitution" defaultValue={d.constitution || "proprietorship"}>
            {[["proprietorship", "Sole proprietorship"], ["partnership", "Partnership firm"], ["llp", "LLP"], ["private_limited", "Private limited company"], ["other", "Other"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Industry" htmlFor="industry">
          <Select id="industry" name="industry" defaultValue={d.industry || "trading"}>
            {[["manufacturing", "Manufacturing"], ["trading", "Trading / retail / wholesale"], ["services", "Services"], ["agriculture_allied", "Dairy, poultry or other allied farming"], ["other", "Other"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Years in business" htmlFor="yearsInBusiness" error={err("yearsInBusiness")}>
          <Input id="yearsInBusiness" name="yearsInBusiness" inputMode="decimal" defaultValue={d.yearsInBusiness} {...a11y("yearsInBusiness")} />
        </Field>
        <Field label="Annual turnover (last financial year)" htmlFor="annualTurnover" error={err("annualTurnover")}>
          <MoneyInput id="annualTurnover" name="annualTurnover" defaultValue={d.annualTurnover} {...a11y("annualTurnover")} />
        </Field>
        <Field label="Net profit (optional)" htmlFor="annualNetProfit" error={err("annualNetProfit")} hint="As shown in your ITR">
          <MoneyInput id="annualNetProfit" name="annualNetProfit" defaultValue={d.annualNetProfit} />
        </Field>
      </div>
      {yn("udyamRegistered", "Is the business Udyam registered?", "Registration is free on the government's Udyam portal and many MSME schemes need it.")}
      {yn("gstRegistered", "Is the business GST registered?")}
      {yn("collateralAvailable", "Can you offer property as security if a lender asks?", "Not required. Some lenders offer larger amounts or lower rates with security; government credit-guarantee cover can replace it for eligible loans.")}
      <Footer appId={appId} step="property" pending={pending} message={state.message} />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 7 */
type Person = { fullName: string; relationship: string; dateOfBirth: string; employmentType: string; monthlyNetIncome: string; existingMonthlyEmis: string };
const blankPerson: Person = { fullName: "", relationship: "spouse", dateOfBirth: "", employmentType: "salaried", monthlyNetIncome: "", existingMonthlyEmis: "0" };

export function CoApplicantForm({ appId, action, has, people }: { appId: string; action: Action; has: boolean | null; people: Person[] }) {
  const { state, formAction, pending, err, a11y } = useStep(action);
  const [yes, setYes] = useState(has === null ? "" : has ? "yes" : "no");
  const [list, setList] = useState<Person[]>(people.length ? people : [blankPerson]);
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <p className="text-ink-soft">A co-applicant&apos;s income can raise how much you can borrow. Many lenders also require co-owners of the property to be co-applicants.</p>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Is anyone applying with you?</legend>
        <div className="flex gap-6">
          {[["yes", "Yes"], ["no", "No, just me"]].map(([v, l]) => (
            <label key={v} className="flex items-center gap-2"><input type="radio" name="hasCoApplicant" value={v} checked={yes === v} onChange={() => setYes(v!)} className="h-4 w-4 accent-blue" required />{l}</label>
          ))}
        </div>
      </fieldset>
      {yes === "yes" && (
        <>
          {list.map((p, i) => (
            <fieldset key={i} className="space-y-4 rounded-lg border border-line p-4">
              <legend className="px-1 text-sm font-semibold">Co-applicant {i + 1}</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor={`cn${i}`} error={err(`people.${i}.fullName`)}>
                  <Input id={`cn${i}`} name={`people.${i}.fullName`} defaultValue={p.fullName} {...a11y(`people.${i}.fullName`)} />
                </Field>
                <Field label="Relationship to you" htmlFor={`cr${i}`}>
                  <Select id={`cr${i}`} name={`people.${i}.relationship`} defaultValue={p.relationship}>
                    {[["spouse", "Spouse"], ["parent", "Parent"], ["child", "Child"], ["sibling", "Sibling"], ["other", "Other"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                </Field>
                <Field label="Date of birth" htmlFor={`cd${i}`} error={err(`people.${i}.dateOfBirth`)}>
                  <Input id={`cd${i}`} name={`people.${i}.dateOfBirth`} type="date" defaultValue={p.dateOfBirth} {...a11y(`people.${i}.dateOfBirth`)} />
                </Field>
                <Field label="How they earn" htmlFor={`ce${i}`}>
                  <Select id={`ce${i}`} name={`people.${i}.employmentType`} defaultValue={p.employmentType}>
                    {EMPLOYMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    <option value="not_earning">Not earning</option>
                  </Select>
                </Field>
                <Field label="Monthly take-home income" htmlFor={`ci${i}`} error={err(`people.${i}.monthlyNetIncome`)}>
                  <MoneyInput id={`ci${i}`} name={`people.${i}.monthlyNetIncome`} defaultValue={p.monthlyNetIncome} />
                </Field>
                <Field label="Their existing EMIs" htmlFor={`cm${i}`} error={err(`people.${i}.existingMonthlyEmis`)}>
                  <MoneyInput id={`cm${i}`} name={`people.${i}.existingMonthlyEmis`} defaultValue={p.existingMonthlyEmis} />
                </Field>
              </div>
              {list.length > 1 && <Button type="button" variant="link" size="sm" className="text-red" onClick={() => setList(list.filter((_, j) => j !== i))}>Remove</Button>}
            </fieldset>
          ))}
          {list.length < 3 && <Button type="button" variant="outline" onClick={() => setList([...list, blankPerson])}>Add another co-applicant</Button>}
        </>
      )}
      <Footer appId={appId} step="co-applicant" pending={pending} message={state.message} />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 9 */
export function ReviewForm({ appId, action, consents, missing }: { appId: string; action: Action; consents: { key: string; text: string }[]; missing: string[] }) {
  const { state, formAction, pending } = useStep(action);
  return (
    <form action={formAction} className="space-y-5">
      {missing.length > 0 && (
        <Notice tone="warn" title="Some sections still need attention">
          <ul className="list-disc pl-5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </Notice>
      )}
      <fieldset className="space-y-3">
        <legend className="mb-2 font-display text-lg font-semibold">Your consent</legend>
        <p className="text-sm text-muted">Each consent is recorded with its version and time. You can see and withdraw them later under Privacy and consent.</p>
        {consents.map((c) => (
          <label key={c.key} className="flex gap-3 rounded-md border border-line p-3 text-sm">
            <input type="checkbox" name="consents" value={c.key} className="mt-0.5 h-4 w-4 shrink-0 accent-blue" required />
            <span>{c.text}</span>
          </label>
        ))}
      </fieldset>
      <Footer appId={appId} step="review" pending={pending} message={state.message} label="Record consent and continue" />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 10 */
export function SubmitForm({ appId, action, idempotencyKey, disabled }: { appId: string; action: Action; idempotencyKey: string; disabled: boolean }) {
  const { state, formAction, pending } = useStep(action);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      {state.message && <Notice tone="danger">{state.message}</Notice>}
      <div className="flex items-center justify-between gap-3 border-t border-line pt-6">
        <Button asChild variant="ghost"><Link href={`/apply/${appId}/review`}>Back</Link></Button>
        <Button type="submit" size="lg" disabled={pending || disabled}>{pending ? "Submitting…" : "Submit application"}</Button>
      </div>
    </form>
  );
}
