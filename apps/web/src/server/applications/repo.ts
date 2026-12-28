import "server-only";
import { many, one, type Tx } from "@/server/db";
import type { ApplicationStatus } from "@/lib/domain";
import type { LoanPurpose, EmploymentType } from "@loanapp/finance";

export interface ApplicationRow {
  id: string;
  reference_no: string;
  user_id: string;
  loan_purpose: LoanPurpose;
  status: ApplicationStatus;
  requested_amount: number | null;
  tenure_months: number | null;
  preferred_product_id: string | null;
  preferred_partner_id: string | null;
  has_co_applicant: boolean;
  current_step: number;
  credit_score_band: string | null;
  credit_concerns: string[];
  loan_use: string | null;
  submitted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ApplicantRow {
  full_name: string;
  date_of_birth: string;
  email: string | null;
  phone: string;
  residential_status: "resident" | "nri";
  city: string;
  state: string;
  pincode: string | null;
}

export interface IncomeRow {
  id: string;
  co_applicant_id: string | null;
  employment_type: EmploymentType;
  employer_or_business: string;
  monthly_net_income: number;
  other_monthly_income: number;
  years_in_current_work: number;
}

export interface LiabilityRow {
  id: string;
  liability_type: string;
  lender_name: string | null;
  monthly_emi: number;
  outstanding_amount: number;
}

export interface PropertyRow {
  property_identified: boolean;
  property_type: string | null;
  construction_stage: string | null;
  seller_type: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  estimated_value: number | null;
  down_payment: number;
  land_area_acres: number | null;
  applicant_is_agriculturist: boolean | null;
}

export interface BusinessRow {
  business_name: string;
  constitution: string;
  industry: string;
  years_in_business: number;
  annual_turnover: number;
  annual_net_profit: number | null;
  udyam_registered: boolean;
  gst_registered: boolean;
  collateral_available: boolean;
}

export interface CoApplicantRow {
  id: string;
  full_name: string;
  relationship: string;
  date_of_birth: string;
  employment_type: string;
  monthly_net_income: number;
  existing_monthly_emis: number;
}

export interface DocumentRow {
  id: string;
  doc_type: string;
  version: number;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  scan_status: "pending" | "clean" | "infected" | "error";
  review_status: "pending" | "accepted" | "rejected";
  review_note: string | null;
  created_at: Date;
}

export interface TaskRow {
  id: string;
  title: string;
  detail: string | null;
  responsible: "customer" | "platform" | "lender";
  doc_type: string | null;
  status: "open" | "done" | "cancelled";
  created_at: Date;
  completed_at: Date | null;
}

export interface HistoryRow {
  id: string;
  from_status: string | null;
  to_status: ApplicationStatus;
  source: string;
  note: string | null;
  created_at: Date;
}

export interface FullApplication {
  app: ApplicationRow;
  applicant: ApplicantRow | null;
  incomes: IncomeRow[];
  liabilities: LiabilityRow[];
  property: PropertyRow | null;
  business: BusinessRow | null;
  coApplicants: CoApplicantRow[];
  documents: DocumentRow[];
  tasks: TaskRow[];
  history: HistoryRow[];
  product: { id: string; name: string; partner_name: string; data_status: string } | null;
}

/** Loads everything RLS lets the current context see. Returns null if not visible. */
export async function loadApplication(tx: Tx, id: string): Promise<FullApplication | null> {
  const app = await one<ApplicationRow>(tx, "select * from applications where id = $1", [id]);
  if (!app) return null;
  const [applicant, incomes, liabilities, property, business, coApplicants, documents, tasks, history, product] = await Promise.all([
    one<ApplicantRow>(tx, "select full_name, date_of_birth, email::text as email, phone, residential_status, city, state, pincode from applicants where application_id = $1", [id]),
    many<IncomeRow>(tx, "select id, co_applicant_id, employment_type, employer_or_business, monthly_net_income, other_monthly_income, years_in_current_work from income_records where application_id = $1 order by created_at", [id]),
    many<LiabilityRow>(tx, "select id, liability_type, lender_name, monthly_emi, outstanding_amount from liability_records where application_id = $1 order by created_at", [id]),
    one<PropertyRow>(tx, "select property_identified, property_type, construction_stage, seller_type, city, state, pincode, estimated_value, down_payment, land_area_acres, applicant_is_agriculturist from property_details where application_id = $1", [id]),
    one<BusinessRow>(tx, "select business_name, constitution, industry, years_in_business, annual_turnover, annual_net_profit, udyam_registered, gst_registered, collateral_available from business_details where application_id = $1", [id]),
    many<CoApplicantRow>(tx, "select id, full_name, relationship, date_of_birth, employment_type, monthly_net_income, existing_monthly_emis from co_applicants where application_id = $1 order by created_at", [id]),
    many<DocumentRow>(tx, "select id, doc_type, version, original_filename, mime_type, size_bytes, scan_status, review_status, review_note, created_at from application_documents where application_id = $1 and deleted_at is null order by doc_type, version desc", [id]),
    many<TaskRow>(tx, "select id, title, detail, responsible, doc_type, status, created_at, completed_at from application_tasks where application_id = $1 order by status = 'open' desc, created_at desc", [id]),
    many<HistoryRow>(tx, "select id, from_status, to_status, source, note, created_at from application_status_history where application_id = $1 order by created_at", [id]),
    app.preferred_product_id
      ? one<{ id: string; name: string; partner_name: string; data_status: string }>(
          tx,
          "select p.id, p.name, lp.name as partner_name, p.data_status from lender_products p join lender_partners lp on lp.id = p.partner_id where p.id = $1",
          [app.preferred_product_id],
        )
      : Promise.resolve(null),
  ]);
  return { app, applicant, incomes, liabilities, property, business, coApplicants, documents, tasks, history, product };
}
