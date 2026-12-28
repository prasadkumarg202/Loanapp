import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatINR, formatTenure } from "@loanapp/finance";
import {
  basicAction,
  businessAction,
  coApplicantAction,
  documentsContinueAction,
  incomeAction,
  liabilitiesAction,
  loanAction,
  loanUseAction,
  propertyAction,
  reviewAction,
  submitAction,
} from "@/app/actions/apply";
import { DocumentList } from "@/components/documents/DocumentList";
import { Button, Notice } from "@/components/ui";
import { BasicForm, BusinessForm, CoApplicantForm, IncomeForm, LiabilitiesForm, LoanForm, LoanUseForm, PropertyForm, ReviewForm, SubmitForm } from "@/components/wizard/forms";
import { WizardShell } from "@/components/wizard/WizardShell";
import { CREDIT_SCORE_BANDS, employmentLabel, purposeLabel } from "@/lib/domain";
import { CONSENTS, LOAN_USES } from "@/lib/validation";
import { stepByKey, stepByNumber, type StepKey } from "@/lib/wizard";
import { AppError, checklistStatus, getOwnApplication, missingSections } from "@/server/applications/service";
import { requireUserWithPhone } from "@/server/auth/session";
import { publishedProducts } from "@/server/customer/service";

export const metadata = { title: "Your application", robots: { index: false } };

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export default async function StepPage({ params, searchParams }: { params: Promise<{ id: string; step: string }>; searchParams: Promise<{ product?: string }> }) {
  const { id, step } = await params;
  const { product } = await searchParams;
  const user = await requireUserWithPhone(`/apply/${id}/${step}`);
  const meta = stepByKey(step);
  if (!meta || meta.key === "mobile") notFound();
  const full = await getOwnApplication(user, id).catch((e) => (e instanceof AppError ? null : Promise.reject(e)));
  if (!full) notFound();
  if (full.app.status !== "draft") redirect(`/account/applications/${id}`);
  if (meta.n > full.app.current_step) redirect(`/apply/${id}/${stepByNumber(full.app.current_step).key}`);

  const key = meta.key as StepKey;
  const { app, applicant, incomes, liabilities, property, coApplicants } = full;
  const primary = incomes.find((i) => !i.co_applicant_id);
  let body: React.ReactNode;

  switch (key) {
    case "basic":
      body = (
        <BasicForm
          appId={id}
          action={basicAction.bind(null, id)}
          d={{
            fullName: s(applicant?.full_name ?? user.fullName),
            dateOfBirth: s(applicant?.date_of_birth),
            email: s(applicant?.email ?? user.email),
            residentialStatus: s(applicant?.residential_status),
            city: s(applicant?.city),
            state: s(applicant?.state),
            pincode: s(applicant?.pincode),
          }}
        />
      );
      break;
    case "income":
      body = (
        <IncomeForm
          appId={id}
          action={incomeAction.bind(null, id)}
          d={{
            employmentType: s(primary?.employment_type ?? (applicant?.residential_status === "nri" ? "nri_salaried" : "")),
            employerOrBusiness: s(primary?.employer_or_business),
            monthlyNetIncome: s(primary?.monthly_net_income),
            otherMonthlyIncome: s(primary?.other_monthly_income),
            yearsInCurrentWork: s(primary?.years_in_current_work),
          }}
        />
      );
      break;
    case "liabilities":
      body = (
        <LiabilitiesForm
          appId={id}
          action={liabilitiesAction.bind(null, id)}
          items={liabilities.map((l) => ({ liabilityType: l.liability_type, lenderName: s(l.lender_name), monthlyEmi: s(l.monthly_emi), outstandingAmount: s(l.outstanding_amount) }))}
        />
      );
      break;
    case "loan": {
      const products = await publishedProducts().catch(() => []);
      body = (
        <LoanForm
          appId={id}
          action={loanAction.bind(null, id)}
          products={products.map((p) => ({ id: p.id, label: `${p.partner} — ${p.name}`, purposes: p.purposes, illustrative: p.data_status !== "verified", lowScore: p.considers_low_credit_score }))}
          d={{
            loanPurpose: app.loan_purpose,
            requestedAmount: s(app.requested_amount),
            tenureMonths: s(app.tenure_months),
            preferredProductId: s(app.preferred_product_id ?? product),
            creditScoreBand: s(app.credit_score_band),
            creditConcerns: app.credit_concerns ?? [],
          }}
        />
      );
      break;
    }
    case "property":
      body = app.loan_purpose === "personal" ? (
        <LoanUseForm appId={id} action={loanUseAction.bind(null, id)} value={s(app.loan_use)} />
      ) : app.loan_purpose === "msme_business" ? (
        <BusinessForm
          appId={id}
          action={businessAction.bind(null, id)}
          d={{
            businessName: s(full.business?.business_name ?? primary?.employer_or_business),
            constitution: s(full.business?.constitution),
            industry: s(full.business?.industry),
            yearsInBusiness: s(full.business?.years_in_business ?? primary?.years_in_current_work),
            annualTurnover: s(full.business?.annual_turnover),
            annualNetProfit: s(full.business?.annual_net_profit),
            udyamRegistered: full.business ? (full.business.udyam_registered ? "yes" : "no") : "no",
            gstRegistered: full.business ? (full.business.gst_registered ? "yes" : "no") : "no",
            collateralAvailable: full.business ? (full.business.collateral_available ? "yes" : "no") : "no",
          }}
        />
      ) : (
        <PropertyForm
          appId={id}
          purpose={app.loan_purpose}
          action={propertyAction.bind(null, id)}
          d={{
            propertyIdentified: property ? (property.property_identified ? "yes" : "no") : "yes",
            propertyType: s(property?.property_type),
            constructionStage: s(property?.construction_stage),
            sellerType: s(property?.seller_type),
            city: s(property?.city),
            state: s(property?.state),
            pincode: s(property?.pincode),
            estimatedValue: s(property?.estimated_value),
            downPayment: s(property?.down_payment),
            landAreaAcres: s(property?.land_area_acres),
            applicantIsAgriculturist: property?.applicant_is_agriculturist == null ? "" : property.applicant_is_agriculturist ? "yes" : "no",
          }}
        />
      );
      break;
    case "co-applicant":
      body = (
        <CoApplicantForm
          appId={id}
          action={coApplicantAction.bind(null, id)}
          has={app.current_step > 7 ? app.has_co_applicant : null}
          people={coApplicants.map((c) => ({
            fullName: c.full_name, relationship: c.relationship, dateOfBirth: c.date_of_birth, employmentType: c.employment_type,
            monthlyNetIncome: s(c.monthly_net_income), existingMonthlyEmis: s(c.existing_monthly_emis),
          }))}
        />
      );
      break;
    case "documents": {
      const items = checklistStatus(full);
      const outstanding = items.filter((i) => i.required && i.state !== "uploaded" && i.state !== "accepted").length;
      body = (
        <div className="space-y-6">
          <p className="text-ink-soft">Upload what you have now — PDF, JPG or PNG, up to 10 MB each. On a phone you can photograph a document directly. Anything you skip can be added after you submit.</p>
          <DocumentList applicationId={id} items={items} canUpload path={`/apply/${id}/documents`} />
          {outstanding > 0 && <Notice tone="info">{outstanding} required document{outstanding > 1 ? "s" : ""} still to add. You can continue and upload them later from your account.</Notice>}
          <form action={documentsContinueAction.bind(null, id)} className="flex items-center justify-between border-t border-line pt-6">
            <Button asChild variant="ghost"><Link href={`/apply/${id}/co-applicant`}>Back</Link></Button>
            <Button type="submit" size="lg">Continue to review</Button>
          </form>
        </div>
      );
      break;
    }
    case "review": {
      const missing = missingSections(full);
      const totalEmis = liabilities.reduce((a, l) => a + l.monthly_emi, 0);
      body = (
        <div className="space-y-8">
          <dl className="divide-y divide-line rounded-lg border border-line">
            {[
              ["Applicant", applicant ? `${applicant.full_name}, ${applicant.city}, ${applicant.state}` : "Not completed", "basic"],
              ["Income", primary ? `${employmentLabel(primary.employment_type)} at ${primary.employer_or_business}, ${formatINR(primary.monthly_net_income)} a month` : "Not completed", "income"],
              ["Existing EMIs", liabilities.length ? `${liabilities.length} loan${liabilities.length > 1 ? "s" : ""}, ${formatINR(totalEmis)} a month` : "None", "liabilities"],
              ["Loan", app.requested_amount ? `${purposeLabel(app.loan_purpose)}, ${formatINR(app.requested_amount)} over ${formatTenure(app.tenure_months ?? 0)}` : "Not completed", "loan"],
              ["Lender preference", full.product ? `${full.product.partner_name} — ${full.product.name}${full.product.data_status !== "verified" ? " (demo data)" : ""}` : "Decide later", "loan"],
              ["Credit history (as you told us)", CREDIT_SCORE_BANDS.find((b) => b.value === app.credit_score_band)?.label ?? "Not answered", "loan"],
              ...(app.loan_purpose === "personal"
                ? [["Loan use", LOAN_USES.find(([v]) => v === app.loan_use)?.[1] ?? "Not completed", "property"]]
                : app.loan_purpose === "msme_business"
                  ? [["Business", full.business ? `${full.business.business_name}, ${full.business.years_in_business} yrs, turnover ${formatINR(full.business.annual_turnover)}` : "Not completed", "property"]]
                  : [["Property", property ? (property.property_identified ? `${property.city ?? ""} ${property.estimated_value ? `valued at ${formatINR(property.estimated_value)}` : ""}`.trim() : "Not chosen yet") + (property.down_payment ? `, your contribution ${formatINR(property.down_payment)}` : "") : "Not completed", "property"]]),
              ["Co-applicants", coApplicants.length ? coApplicants.map((c) => c.full_name).join(", ") : "None", "co-applicant"],
              ["Documents", `${full.documents.length ? new Set(full.documents.map((d) => d.doc_type)).size : 0} uploaded`, "documents"],
            ].map(([k, v, step]) => (
              <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-[160px_1fr_auto] sm:items-baseline sm:gap-4">
                <dt className="text-sm text-muted">{k}</dt>
                <dd>{v}</dd>
                <dd><Link href={`/apply/${id}/${step}`} className="text-sm">Change</Link></dd>
              </div>
            ))}
          </dl>
          <ReviewForm appId={id} action={reviewAction.bind(null, id)} missing={missing} consents={Object.entries(CONSENTS).map(([k, v]) => ({ key: k, text: v.text }))} />
        </div>
      );
      break;
    }
    case "submit": {
      const missing = missingSections(full);
      body = (
        <div className="space-y-6">
          <p className="text-ink-soft">When you submit, we check your documents and tell you exactly what&apos;s still needed. Your application is sent to a lender only after our team has verified it, and only to a lender covered by your consent.</p>
          <ul className="space-y-2 text-sm text-ink-soft">
            <li>You&apos;ll get a reference number straight away.</li>
            <li>You can follow every step from your account, including who is acting next.</li>
            <li>You can withdraw at any time before the loan is disbursed.</li>
          </ul>
          {missing.length > 0 && <Notice tone="warn" title="Complete these first">{missing.join(", ")}</Notice>}
          <Notice tone="info">Submitting is not a loan approval. Only the lender can approve a loan, in writing.</Notice>
          <SubmitForm appId={id} action={submitAction.bind(null, id)} idempotencyKey={randomUUID()} disabled={missing.length > 0} />
        </div>
      );
      break;
    }
    default:
      notFound();
  }

  return (
    <WizardShell appId={id} reference={app.reference_no} purpose={app.loan_purpose} current={key} reached={app.current_step}>
      {body}
    </WizardShell>
  );
}
