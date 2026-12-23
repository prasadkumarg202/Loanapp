"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { formatINRCompact } from "@loanapp/finance";
import type { StepState } from "@/app/actions/apply";
import { Button, Field, Input, MoneyInput, Notice, Select } from "@/components/ui";
import { EMPLOYMENT_TYPES, INDIAN_STATES, LOAN_PURPOSES } from "@/lib/domain";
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
export function LoanForm({ appId, action, d, products }: { appId: string; action: Action; d: Record<string, string>; products: { id: string; label: string; purposes: string[]; illustrative: boolean }[] }) {
  const { state, formAction, pending, err, a11y } = useStep(action);
  const [purpose, setPurpose] = useState(d.loanPurpose || "purchase");
  const [amount, setAmount] = useState(d.requestedAmount || "");
  const [years, setYears] = useState(d.tenureYears || "20");
  const options = products.filter((p) => p.purposes.includes(purpose));
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field label="What is the loan for?" htmlFor="loanPurpose" error={err("loanPurpose")}>
        <Select id="loanPurpose" name="loanPurpose" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
          {LOAN_PURPOSES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </Select>
      </Field>
      <Field label="Loan amount you need" htmlFor="requestedAmount" error={err("requestedAmount")} hint={Number(amount.replace(/\D/g, "")) > 0 ? formatINRCompact(Number(amount.replace(/\D/g, ""))) : "Not sure? Use the eligibility estimate first."}>
        <MoneyInput id="requestedAmount" name="requestedAmount" value={amount} onChange={(e) => setAmount(e.target.value)} {...a11y("requestedAmount")} required />
      </Field>
      <Field label="Tenure (years)" htmlFor="tenureYears" error={err("tenureMonths")}>
        <Input id="tenureYears" name="tenureYears" inputMode="numeric" value={years} onChange={(e) => setYears(e.target.value.replace(/\D/g, ""))} className="max-w-[120px]" {...a11y("tenureMonths")} required />
        <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Tenure presets">
          {[10, 15, 20, 25, 30].map((y) => (
            <button key={y} type="button" aria-pressed={years === String(y)} onClick={() => setYears(String(y))} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-soft aria-pressed:border-blue aria-pressed:bg-sky aria-pressed:text-blue-dark">{y} years</button>
          ))}
        </div>
      </Field>
      <Field label="Preferred lender product (optional)" htmlFor="preferredProductId" error={err("preferredProductId")} hint="Leave as 'Decide later' to choose after verification.">
        <Select id="preferredProductId" name="preferredProductId" defaultValue={d.preferredProductId ?? ""}>
          <option value="">Decide later</option>
          {options.map((p) => <option key={p.id} value={p.id}>{p.label}{p.illustrative ? " (demo data)" : ""}</option>)}
        </Select>
      </Field>
      <Footer appId={appId} step="loan" pending={pending} message={state.message} />
    </form>
  );
}

/* ---------------------------------------------------------------- Step 6 */
export function PropertyForm({ appId, action, d }: { appId: string; action: Action; d: Record<string, string> }) {
  const { state, formAction, pending, err, a11y } = useStep(action);
  const [identified, setIdentified] = useState(d.propertyIdentified || "yes");
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Have you chosen the property?</legend>
        <div className="flex gap-6">
          {[["yes", "Yes"], ["no", "Not yet"]].map(([v, l]) => (
            <label key={v} className="flex items-center gap-2"><input type="radio" name="propertyIdentified" value={v} checked={identified === v} onChange={() => setIdentified(v!)} className="h-4 w-4 accent-blue" />{l}</label>
          ))}
        </div>
      </fieldset>
      {identified === "yes" ? (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Property type" htmlFor="propertyType" error={err("propertyType")}>
              <Select id="propertyType" name="propertyType" defaultValue={d.propertyType ?? "apartment"} {...a11y("propertyType")}>
                {[["apartment", "Apartment / flat"], ["independent_house", "Independent house"], ["villa", "Villa"], ["plot", "Plot"], ["commercial", "Commercial"], ["other", "Other"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Stage" htmlFor="constructionStage">
              <Select id="constructionStage" name="constructionStage" defaultValue={d.constructionStage ?? "ready"}>
                {[["ready", "Ready to move"], ["under_construction", "Under construction"], ["plot_only", "Plot only"], ["existing_home", "Home I already own"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Buying from" htmlFor="sellerType">
              <Select id="sellerType" name="sellerType" defaultValue={d.sellerType ?? "builder"}>
                {[["builder", "Builder / developer"], ["resale", "Resale (individual owner)"], ["development_authority", "Development authority"], ["self_construction", "Self-construction"], ["not_applicable", "Not applicable"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="City" htmlFor="pcity" error={err("city")}>
              <Input id="pcity" name="city" defaultValue={d.city} {...a11y("city")} />
            </Field>
            <Field label="State" htmlFor="pstate" error={err("state")}>
              <Select id="pstate" name="state" defaultValue={d.state ?? ""}>
                <option value="">Choose a state</option>
                {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
              </Select>
            </Field>
            <Field label="PIN code (optional)" htmlFor="ppincode" error={err("pincode")}>
              <Input id="ppincode" name="pincode" inputMode="numeric" maxLength={6} defaultValue={d.pincode} {...a11y("pincode")} />
            </Field>
          </div>
          <Field label="Property value or agreement price" htmlFor="estimatedValue" error={err("estimatedValue")}>
            <MoneyInput id="estimatedValue" name="estimatedValue" defaultValue={d.estimatedValue} {...a11y("estimatedValue")} />
          </Field>
        </>
      ) : (
        <Notice tone="info">That&apos;s fine — you can still apply. Lenders often give an in-principle view first; property documents are checked once you&apos;ve chosen one.</Notice>
      )}
      <Field label="Down payment you plan to make" htmlFor="downPayment" error={err("downPayment")} hint="Your own contribution, excluding stamp duty and registration">
        <MoneyInput id="downPayment" name="downPayment" defaultValue={d.downPayment || "0"} {...a11y("downPayment")} />
      </Field>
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
