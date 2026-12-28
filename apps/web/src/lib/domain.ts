import type { EmploymentType, LoanPurpose } from "@loanapp/finance";

export type PurposeGroup = "home" | "property" | "personal_business";

export const LOAN_PURPOSES: { value: LoanPurpose; label: string; short: string; href: string; group: PurposeGroup }[] = [
  { value: "purchase", label: "Home purchase", short: "Buy a ready or under-construction home", href: "/home-loans", group: "home" },
  { value: "construction", label: "Home construction", short: "Build on land you already own", href: "/home-construction-loan", group: "home" },
  { value: "plot_construction", label: "Plot + construction", short: "Buy a plot and build on it", href: "/plot-and-construction-loan", group: "home" },
  { value: "renovation", label: "Renovation", short: "Repair, extend or upgrade your home", href: "/home-renovation-loan", group: "home" },
  { value: "balance_transfer", label: "Balance transfer", short: "Move an existing loan to a lower cost", href: "/balance-transfer-calculator", group: "home" },
  { value: "top_up", label: "Top-up loan", short: "Extra funds on an existing home loan", href: "/home-loan-top-up", group: "home" },
  { value: "plot_purchase", label: "Plot loan", short: "Buy a residential plot now, build later", href: "/plot-loans", group: "property" },
  { value: "agricultural_land", label: "Farm land loan", short: "Buy agricultural land", href: "/agricultural-land-loans", group: "property" },
  { value: "loan_against_property", label: "Loan against property", short: "Borrow against a property you own", href: "/loan-against-property", group: "property" },
  { value: "personal", label: "Personal loan", short: "Wedding, medical, education or other needs", href: "/personal-loans", group: "personal_business" },
  { value: "msme_business", label: "MSME business loan", short: "Working capital, machinery or expansion", href: "/msme-business-loans", group: "personal_business" },
];

export const PURPOSE_GROUPS: { key: PurposeGroup; label: string }[] = [
  { key: "home", label: "Home loans" },
  { key: "property", label: "Land and property" },
  { key: "personal_business", label: "Personal and business" },
];

export const CREDIT_SCORE_BANDS = [
  { value: "750_plus", label: "750 or above" },
  { value: "700_749", label: "700 to 749" },
  { value: "650_699", label: "650 to 699" },
  { value: "below_650", label: "Below 650" },
  { value: "no_history", label: "No credit history yet" },
  { value: "unknown", label: "I don't know" },
] as const;

export const CREDIT_CONCERNS = [
  { value: "late_payments", label: "Late or missed EMI or card payments" },
  { value: "settled", label: "A loan or card was settled for less than owed" },
  { value: "written_off", label: "A loan was written off" },
  { value: "overdue_now", label: "I have an overdue loan right now" },
  { value: "report_error", label: "I think my credit report has a mistake" },
] as const;

export const lowScoreProfile = (band: string | null | undefined, concerns: string[] = []) =>
  band === "below_650" || band === "650_699" || band === "no_history" || concerns.some((c) => c !== "report_error");

export const purposeLabel = (p: string) => LOAN_PURPOSES.find((x) => x.value === p)?.label ?? p;

export const EMPLOYMENT_TYPES: { value: EmploymentType; label: string }[] = [
  { value: "salaried", label: "Salaried" },
  { value: "self_employed_professional", label: "Self-employed professional (doctor, CA, architect…)" },
  { value: "self_employed_business", label: "Self-employed business owner" },
  { value: "nri_salaried", label: "NRI (salaried abroad)" },
];
export const employmentLabel = (e: string) => EMPLOYMENT_TYPES.find((x) => x.value === e)?.label ?? e;

export const APPLICATION_STATUSES = [
  "draft",
  "submitted",
  "documents_pending",
  "documents_received",
  "verification_in_progress",
  "submitted_to_lender",
  "lender_review",
  "additional_info_requested",
  "approved",
  "declined",
  "withdrawal_requested",
  "withdrawn",
  "disbursed",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_META: Record<
  ApplicationStatus,
  { label: string; tone: "neutral" | "info" | "warn" | "success" | "danger"; who: "you" | "us" | "lender" | "none"; explain: string }
> = {
  draft: { label: "Draft", tone: "neutral", who: "you", explain: "Your application is saved. Finish the remaining steps to submit it." },
  submitted: { label: "Details submitted", tone: "info", who: "us", explain: "We have your details and are checking which documents are still needed." },
  documents_pending: { label: "Documents pending", tone: "warn", who: "you", explain: "Some documents are still needed. Upload them from the Documents tab." },
  documents_received: { label: "Documents received", tone: "info", who: "us", explain: "All listed documents are uploaded. Our team will review them next." },
  verification_in_progress: { label: "Verification in progress", tone: "info", who: "us", explain: "Our team is checking that your documents are complete and readable." },
  submitted_to_lender: { label: "Sent to lender", tone: "info", who: "lender", explain: "Your application has been sent to the lender. Their decision is theirs alone." },
  lender_review: { label: "Lender review", tone: "info", who: "lender", explain: "The lender has told us they are reviewing your application." },
  additional_info_requested: { label: "More information needed", tone: "warn", who: "you", explain: "Something more is needed. See the open tasks below." },
  approved: { label: "Approved by lender", tone: "success", who: "lender", explain: "The lender has reported a sanction. Their sanction letter has the binding terms." },
  declined: { label: "Declined by lender", tone: "danger", who: "none", explain: "The lender has reported that it cannot offer this loan." },
  withdrawal_requested: { label: "Withdrawal requested", tone: "warn", who: "us", explain: "We are closing this application as you asked." },
  withdrawn: { label: "Withdrawn", tone: "neutral", who: "none", explain: "This application is closed." },
  disbursed: { label: "Disbursed", tone: "success", who: "none", explain: "The lender has reported the loan as disbursed." },
};

/** Statuses only an authorised lender update may set (also enforced by a DB trigger). */
export const LENDER_ONLY_STATUSES: ApplicationStatus[] = ["lender_review", "approved", "declined", "disbursed"];
export const TERMINAL_STATUSES: ApplicationStatus[] = ["declined", "withdrawn", "disbursed"];
export const ACTIVE_STATUSES = APPLICATION_STATUSES.filter((s) => !TERMINAL_STATUSES.includes(s));

/** Customer-visible timeline milestones in order. */
export const TIMELINE: { key: ApplicationStatus; label: string }[] = [
  { key: "draft", label: "Draft created" },
  { key: "submitted", label: "Details submitted" },
  { key: "documents_pending", label: "Documents pending" },
  { key: "documents_received", label: "Documents received" },
  { key: "verification_in_progress", label: "Verification in progress" },
  { key: "submitted_to_lender", label: "Submitted to lender" },
  { key: "lender_review", label: "Lender review" },
  { key: "approved", label: "Lender decision" },
];

export const STAFF_ROLES = [
  "super_admin",
  "operations_manager",
  "loan_officer",
  "document_reviewer",
  "partner_manager",
  "support_agent",
  "auditor",
  "seo_manager",
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ROLE_LABELS: Record<StaffRole, string> = {
  super_admin: "Super administrator",
  operations_manager: "Operations manager",
  loan_officer: "Loan application officer",
  document_reviewer: "Document reviewer",
  partner_manager: "Partner manager",
  support_agent: "Customer support agent",
  auditor: "Read-only auditor",
  seo_manager: "SEO manager",
};

export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];
