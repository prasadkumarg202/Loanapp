import type { EmploymentType, LoanPurpose } from "@loanapp/finance";

export interface DocType {
  key: string;
  label: string;
  hint: string;
}

export const DOC_TYPES: Record<string, DocType> = {
  identity_proof: { key: "identity_proof", label: "Identity proof", hint: "Passport, voter ID, driving licence or another officially valid document. Mask Aadhaar digits if you use it." },
  address_proof: { key: "address_proof", label: "Address proof", hint: "Current address document. A recent utility bill also works for many lenders." },
  tax_id: { key: "tax_id", label: "PAN card copy", hint: "A copy of the card. You do not type the number anywhere on this platform." },
  salary_slips: { key: "salary_slips", label: "Salary slips (last 3 months)", hint: "One PDF with all three months is fine." },
  employment_proof: { key: "employment_proof", label: "Employment proof", hint: "Appointment letter or employer ID card." },
  form16: { key: "form16", label: "Form 16 (last 2 years)", hint: "Issued by your employer." },
  bank_statements: { key: "bank_statements", label: "Bank statements (last 6 months)", hint: "The account where your income is credited. Download the PDF from net banking — never share your banking password." },
  itr: { key: "itr", label: "Income tax returns (last 2–3 years)", hint: "ITR acknowledgement with computation of income." },
  business_financials: { key: "business_financials", label: "Business financial statements", hint: "Audited or CA-certified profit & loss and balance sheet, last 2–3 years." },
  business_proof: { key: "business_proof", label: "Business existence proof", hint: "GST registration, shop and establishment licence, or professional registration." },
  nri_documents: { key: "nri_documents", label: "Passport, visa and overseas employment proof", hint: "Valid passport with visa or residence permit, plus employment contract." },
  overseas_bank_statements: { key: "overseas_bank_statements", label: "Overseas and NRE/NRO bank statements", hint: "Last 6 months." },
  sale_agreement: { key: "sale_agreement", label: "Sale agreement / allotment letter", hint: "If you have already identified the property." },
  property_documents: { key: "property_documents", label: "Property title documents", hint: "Title chain, approved plan or other documents the lender asks for. Can be added later." },
  construction_estimate: { key: "construction_estimate", label: "Construction estimate and approved plan", hint: "Estimate from an architect or civil engineer, with the sanctioned building plan." },
  existing_loan_statement: { key: "existing_loan_statement", label: "Existing loan statement", hint: "Statement and sanction letter of the loan you want to transfer or top up." },
  co_applicant_identity: { key: "co_applicant_identity", label: "Co-applicant identity and address proof", hint: "Same documents as for the main applicant." },
  co_applicant_income: { key: "co_applicant_income", label: "Co-applicant income proof", hint: "Salary slips or ITR, depending on how they earn." },
};

export interface ChecklistContext {
  purpose: LoanPurpose;
  employmentType: EmploymentType | null;
  residentialStatus: "resident" | "nri" | null;
  hasCoApplicant: boolean;
  propertyIdentified: boolean;
}

export interface ChecklistItem extends DocType {
  required: boolean;
}

/**
 * Indicative checklist. Lenders publish their own lists and may ask for more;
 * this is configurable and deliberately conservative.
 */
export function buildChecklist(ctx: ChecklistContext): ChecklistItem[] {
  const req = (k: string): ChecklistItem => ({ ...DOC_TYPES[k]!, required: true });
  const opt = (k: string): ChecklistItem => ({ ...DOC_TYPES[k]!, required: false });
  const items: ChecklistItem[] = [req("identity_proof"), req("address_proof"), req("tax_id")];

  switch (ctx.employmentType) {
    case "salaried":
      items.push(req("salary_slips"), req("bank_statements"), opt("employment_proof"), opt("form16"));
      break;
    case "self_employed_professional":
    case "self_employed_business":
      items.push(req("itr"), req("business_financials"), req("bank_statements"), req("business_proof"));
      break;
    case "nri_salaried":
      items.push(req("nri_documents"), req("salary_slips"), req("overseas_bank_statements"));
      break;
    default:
      items.push(req("bank_statements"));
  }

  if (ctx.purpose === "construction" || ctx.purpose === "plot_construction") items.push(req("construction_estimate"));
  if (ctx.purpose === "balance_transfer" || ctx.purpose === "top_up") items.push(req("existing_loan_statement"));
  if (ctx.propertyIdentified) {
    items.push(ctx.purpose === "purchase" ? req("sale_agreement") : opt("sale_agreement"));
    items.push(ctx.purpose === "loan_against_property" ? req("property_documents") : opt("property_documents"));
  } else if (ctx.purpose === "loan_against_property") {
    items.push(req("property_documents"));
  }
  if (ctx.hasCoApplicant) items.push(req("co_applicant_identity"), req("co_applicant_income"));

  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i.key) ? false : (seen.add(i.key), true)));
}

export const UPLOAD_LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  allowed: [
    { mime: "application/pdf", ext: "pdf" },
    { mime: "image/jpeg", ext: "jpg" },
    { mime: "image/png", ext: "png" },
  ],
} as const;
