import pg from "pg";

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
}

const PARTNERS = [
  { name: "Sandbox Lender (Demo)", type: "sandbox", auth: "sandbox", integ: "sandbox", adapter: "sandbox" },
  { name: "Illustrative Bank A", type: "bank", auth: "not_authorized", integ: "none", adapter: null },
  { name: "Illustrative Housing Finance B", type: "housing_finance_company", auth: "not_authorized", integ: "none", adapter: null },
  { name: "Illustrative NBFC C", type: "nbfc", auth: "not_authorized", integ: "none", adapter: null },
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
];

export async function seed(ownerUrl: string, log: (m: string) => void = console.log): Promise<void> {
  const c = new pg.Client({ connectionString: ownerUrl });
  await c.connect();
  try {
    await c.query("begin");

    for (const u of Object.values(DEMO_USERS)) {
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

    const existing = await c.query("select count(*)::int as n from lender_products");
    if ((existing.rows[0] as { n: number }).n === 0) {
      for (const p of PRODUCTS) {
        const { rows } = await c.query<{ id: string }>(
          `insert into lender_products (partner_id, name, purposes, applicant_types, min_amount, max_amount,
             min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min,
             processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents,
             data_status, is_published)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'illustrative',true) returning id`,
          [partnerIds.get(p.partner), p.name, p.purposes, p.applicantTypes, p.min, p.max, p.tenure[0], p.tenure[1],
           p.rateType, p.fee.pct, p.fee.min, p.fee.max, p.fee.flat, p.prepay, p.summary, p.docs],
        );
        await c.query(
          `insert into rate_history (product_id, rate_min_percent, rate_max_percent, effective_from, note)
           values ($1, $2, $3, current_date, 'Illustrative demo rate. No source; not a real offer.')`,
          [rows[0]!.id, p.rate[0], p.rate[1]],
        );
      }
    }

    await c.query(
      `insert into product_eligibility_rules (product_id, version, rules, enabled, source_url)
       select null, 'platform-default-2026-10', '{"see":"packages/finance DEFAULT_RULES"}'::jsonb, true, null
       where not exists (select 1 from product_eligibility_rules where product_id is null)`,
    );

    await c.query("commit");
    log("seeded demo users, fictional lenders and illustrative products");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
}
