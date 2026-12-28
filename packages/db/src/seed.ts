import pg from "pg";
import { dbOptionsFromEnv, sessionSetup, type DbOptions } from "./migrator";

/**
 * Development seed. Every lender here is FICTIONAL and every rate is
 * ILLUSTRATIVE. Nothing in this file describes a real institution's offer.
 */

export const DEMO_USERS = {
  customer: { phone: "+919000000001", name: "Demo Customer" },
  superAdmin: { phone: "+919000000010", name: "Demo Super Admin", role: "super_admin" },
  opsManager: { phone: "+919000000011", name: "Demo Ops Manager", role: "operations_manager" },
  loanOfficer: { phone: "+919000000012", name: "Demo Loan Officer", role: "loan_officer" },
  docReviewer: { phone: "+919000000013", name: "Demo Document Reviewer", role: "document_reviewer" },
  partnerManager: { phone: "+919000000014", name: "Demo Partner Manager", role: "partner_manager" },
  supportAgent: { phone: "+919000000015", name: "Demo Support Agent", role: "support_agent" },
  auditor: { phone: "+919000000016", name: "Demo Auditor", role: "auditor" },
} as const;

const ALL_SALARIED = ["salaried", "self_employed_professional", "self_employed_business", "nri_salaried"];

interface SeedProduct {
  partner: string;
  name: string;
  purposes: string[];
  applicantTypes: string[];
  min: number;
  max: number;
  tenure: [number, number];
  rateType: "floating" | "fixed" | "hybrid";
  rate: [number, number];
  fee: { pct: number; min: number; max: number | null; flat: number };
  prepay: string;
  docs: string[];
  summary: string;
  lowScore?: boolean;
}

const PARTNERS = [
  { name: "Sandbox Lender (Demo)", type: "sandbox", auth: "sandbox", integ: "sandbox", adapter: "sandbox" },
  { name: "Illustrative Bank A", type: "bank", auth: "not_authorized", integ: "none", adapter: null },
  { name: "Illustrative Housing Finance B", type: "housing_finance_company", auth: "not_authorized", integ: "none", adapter: null },
  { name: "Illustrative NBFC C", type: "nbfc", auth: "not_authorized", integ: "none", adapter: null },
  { name: "Illustrative Small Finance Bank D", type: "bank", auth: "not_authorized", integ: "none", adapter: null },
] as const;

const PRODUCTS: SeedProduct[] = [
  {
    partner: "Sandbox Lender (Demo)",
    name: "Sandbox Home Loan",
    purposes: ["purchase", "construction", "plot_construction", "renovation", "balance_transfer", "top_up"],
    applicantTypes: ALL_SALARIED,
    min: 500_000, max: 50_000_000, tenure: [12, 360], rateType: "floating", rate: [8.6, 9.6],
    fee: { pct: 0.5, min: 5_000, max: 25_000, flat: 0 },
    prepay: "Sandbox data. No prepayment charge modelled on floating rate.",
    docs: ["identity_proof", "address_proof", "income_proof", "bank_statements", "property_documents"],
    summary: "Sandbox product used to exercise the end-to-end submission flow.",
  },
  {
    partner: "Illustrative Bank A",
    name: "Home Purchase Loan",
    purposes: ["purchase", "construction", "balance_transfer", "top_up"],
    applicantTypes: ["salaried", "self_employed_professional", "nri_salaried"],
    min: 1_000_000, max: 100_000_000, tenure: [60, 360], rateType: "floating", rate: [8.45, 9.85],
    fee: { pct: 0.35, min: 2_000, max: 10_000, flat: 3_000 },
    prepay: "Illustrative: no charge on floating-rate prepayment by individuals.",
    docs: ["identity_proof", "address_proof", "salary_slips", "bank_statements", "property_documents"],
    summary: "Illustrative product for comparison demos only.",
  },
  {
    partner: "Illustrative Housing Finance B",
    name: "Self-Employed Home Loan",
    purposes: ["purchase", "construction", "plot_construction", "renovation"],
    applicantTypes: ["self_employed_professional", "self_employed_business", "salaried"],
    min: 500_000, max: 30_000_000, tenure: [36, 300], rateType: "floating", rate: [8.9, 10.75],
    fee: { pct: 1.0, min: 5_000, max: null, flat: 0 },
    prepay: "Illustrative: no charge on floating rate; charges may apply on fixed.",
    docs: ["identity_proof", "address_proof", "itr", "business_financials", "bank_statements", "property_documents"],
    summary: "Illustrative product for comparison demos only.",
  },
  {
    partner: "Illustrative NBFC C",
    name: "Loan Against Property",
    purposes: ["loan_against_property", "top_up"],
    applicantTypes: ALL_SALARIED,
    min: 1_000_000, max: 50_000_000, tenure: [12, 180], rateType: "floating", rate: [9.75, 12.5],
    fee: { pct: 1.0, min: 10_000, max: 100_000, flat: 5_000 },
    prepay: "Illustrative: lender-specific charges may apply.",
    docs: ["identity_proof", "address_proof", "income_proof", "bank_statements", "property_documents"],
    summary: "Illustrative product for comparison demos only.",
  },
  {
    partner: "Illustrative Housing Finance B",
    name: "Fixed-Rate Home Loan",
    purposes: ["purchase", "balance_transfer"],
    applicantTypes: ["salaried"],
    min: 1_000_000, max: 20_000_000, tenure: [60, 240], rateType: "fixed", rate: [9.4, 10.2],
    fee: { pct: 0.5, min: 5_000, max: 20_000, flat: 0 },
    prepay: "Illustrative: a prepayment charge may apply on fixed-rate loans.",
    docs: ["identity_proof", "address_proof", "salary_slips", "bank_statements", "property_documents"],
    summary: "Illustrative product for comparison demos only.",
  },
  {
    partner: "Illustrative Bank A",
    name: "Personal Loan",
    purposes: ["personal"],
    applicantTypes: ["salaried", "self_employed_professional"],
    min: 50_000, max: 4_000_000, tenure: [12, 60], rateType: "fixed", rate: [10.75, 16],
    fee: { pct: 1.5, min: 2_000, max: null, flat: 0 },
    prepay: "Illustrative: part-prepayment allowed after 12 EMIs; a charge may apply.",
    docs: ["identity_proof", "address_proof", "salary_slips", "bank_statements"],
    summary: "Illustrative product for comparison demos only.",
  },
  {
    partner: "Illustrative NBFC C",
    name: "Flexible Personal Loan",
    purposes: ["personal"],
    applicantTypes: ALL_SALARIED,
    min: 25_000, max: 1_000_000, tenure: [6, 48], rateType: "fixed", rate: [15, 26],
    fee: { pct: 2.5, min: 1_500, max: null, flat: 0 },
    prepay: "Illustrative: lender-specific charges may apply.",
    docs: ["identity_proof", "address_proof", "bank_statements"],
    summary: "Illustrative product for comparison demos only.",
    lowScore: true,
  },
  {
    partner: "Illustrative NBFC C",
    name: "MSME Business Loan",
    purposes: ["msme_business"],
    applicantTypes: ["self_employed_business", "self_employed_professional"],
    min: 100_000, max: 5_000_000, tenure: [12, 60], rateType: "fixed", rate: [14, 22],
    fee: { pct: 2, min: 5_000, max: null, flat: 0 },
    prepay: "Illustrative: lender-specific charges may apply.",
    docs: ["udyam_certificate", "gst_returns", "business_bank_statements", "itr", "business_financials"],
    summary: "Illustrative product for comparison demos only.",
  },
  {
    partner: "Illustrative Small Finance Bank D",
    name: "Micro Enterprise Loan",
    purposes: ["msme_business"],
    applicantTypes: ["self_employed_business"],
    min: 50_000, max: 1_000_000, tenure: [12, 48], rateType: "fixed", rate: [16, 24],
    fee: { pct: 2, min: 1_000, max: 20_000, flat: 0 },
    prepay: "Illustrative: lender-specific charges may apply.",
    docs: ["udyam_certificate", "business_bank_statements", "business_proof"],
    summary: "Illustrative product for comparison demos only.",
    lowScore: true,
  },
  {
    partner: "Illustrative Housing Finance B",
    name: "Plot Purchase Loan",
    purposes: ["plot_purchase"],
    applicantTypes: ALL_SALARIED,
    min: 500_000, max: 10_000_000, tenure: [12, 180], rateType: "floating", rate: [9.25, 11.5],
    fee: { pct: 0.75, min: 5_000, max: 25_000, flat: 0 },
    prepay: "Illustrative: no charge on floating-rate prepayment by individuals.",
    docs: ["identity_proof", "address_proof", "income_proof", "bank_statements", "plot_title_documents"],
    summary: "Illustrative product for comparison demos only.",
  },
  {
    partner: "Illustrative Small Finance Bank D",
    name: "Agricultural Land Purchase Loan",
    purposes: ["agricultural_land"],
    applicantTypes: ["self_employed_business", "self_employed_professional", "salaried"],
    min: 200_000, max: 5_000_000, tenure: [24, 120], rateType: "floating", rate: [9.5, 12.5],
    fee: { pct: 1, min: 2_500, max: 25_000, flat: 0 },
    prepay: "Illustrative: lender-specific charges may apply.",
    docs: ["identity_proof", "land_records", "encumbrance_certificate", "agricultural_income_proof"],
    summary: "Illustrative product for comparison demos only.",
  },
  {
    partner: "Illustrative Small Finance Bank D",
    name: "Home Loan for Thin or Low Credit Histories",
    purposes: ["purchase", "construction"],
    applicantTypes: ALL_SALARIED,
    min: 500_000, max: 7_500_000, tenure: [60, 300], rateType: "floating", rate: [10.5, 13.5],
    fee: { pct: 1, min: 5_000, max: 30_000, flat: 0 },
    prepay: "Illustrative: no charge on floating-rate prepayment by individuals.",
    docs: ["identity_proof", "address_proof", "income_proof", "bank_statements", "property_documents"],
    summary: "Illustrative product for comparison demos only.",
    lowScore: true,
  },
];

/**
 * Demo staff accounts use well-known phone numbers. Seeding them into a
 * shared or production database would hand out admin access, so they are
 * only created for local databases or when explicitly requested.
 */
export function demoUsersAllowed(ownerUrl: string): boolean {
  if (process.env.SEED_DEMO_USERS === "true") return true;
  if (process.env.NODE_ENV === "production") return false;
  const host = new URL(ownerUrl).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export async function seed(ownerUrl: string, log: (m: string) => void = console.log, opts: DbOptions = dbOptionsFromEnv()): Promise<void> {
  const c = new pg.Client({ connectionString: ownerUrl });
  await c.connect();
  try {
    await c.query(sessionSetup(opts));
    await c.query("begin");
    // On single-role hosts RLS also applies to the owner; the seed acts as a trusted server job.
    await c.query("select set_config('app.system', 'on', true)");

    const withDemoUsers = demoUsersAllowed(ownerUrl);
    for (const u of withDemoUsers ? Object.values(DEMO_USERS) : []) {
      const { rows } = await c.query<{ id: string }>(
        `insert into profiles (phone, full_name) values ($1, $2)
         on conflict (phone) do update set full_name = excluded.full_name returning id`,
        [u.phone, u.name],
      );
      const id = rows[0]!.id;
      await c.query("insert into notification_preferences (user_id) values ($1) on conflict do nothing", [id]);
      if ("role" in u) {
        await c.query("insert into user_roles (user_id, role) values ($1, $2) on conflict do nothing", [id, u.role]);
      }
    }

    const partnerIds = new Map<string, string>();
    for (const p of PARTNERS) {
      const { rows } = await c.query<{ id: string }>(
        `insert into lender_partners (name, lender_type, authorization_status, integration_status, adapter_key, display_allowed, notes)
         values ($1, $2, $3, $4, $5, true, 'Fictional demo lender. Replace with authorised partners before launch.')
         on conflict (name) do update set lender_type = excluded.lender_type returning id`,
        [p.name, p.type, p.auth, p.integ, p.adapter],
      );
      partnerIds.set(p.name, rows[0]!.id);
    }

    // Insert each demo product once (matched by partner + name), so re-running adds new ones only.
    let added = 0;
    for (const p of PRODUCTS) {
      const partnerId = partnerIds.get(p.partner);
      const found = await c.query<{ id: string }>("select id from lender_products where partner_id = $1 and name = $2", [partnerId, p.name]);
      if (found.rows[0]) continue;
      const { rows } = await c.query<{ id: string }>(
        `insert into lender_products (partner_id, name, purposes, applicant_types, min_amount, max_amount,
           min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min,
           processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents,
           data_status, is_published, considers_low_credit_score)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'illustrative',true,$17) returning id`,
        [partnerId, p.name, p.purposes, p.applicantTypes, p.min, p.max, p.tenure[0], p.tenure[1],
         p.rateType, p.fee.pct, p.fee.min, p.fee.max, p.fee.flat, p.prepay, p.summary, p.docs, p.lowScore ?? false],
      );
      await c.query(
        `insert into rate_history (product_id, rate_min_percent, rate_max_percent, effective_from, note)
         values ($1, $2, $3, current_date, 'Illustrative demo rate. No source; not a real offer.')`,
        [rows[0]!.id, p.rate[0], p.rate[1]],
      );
      added++;
    }

    await c.query(
      `insert into product_eligibility_rules (product_id, version, rules, enabled, source_url)
       select null, 'platform-default-2026-10', '{"see":"packages/finance DEFAULT_RULES"}'::jsonb, true, null
       where not exists (select 1 from product_eligibility_rules where product_id is null)`,
    );

    await c.query("commit");
    log(`seeded fictional lenders; ${added} new illustrative product(s); demo staff users ${withDemoUsers ? "created" : "SKIPPED (not a local database; set SEED_DEMO_USERS=true to force)"}`);
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
}
