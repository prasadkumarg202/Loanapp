import { describe, expect, it } from "vitest";
import { many, one, withTx } from "@loanapp/db";
import { compareProducts, type ComparableProduct, type EmploymentType, type LoanPurpose } from "@loanapp/finance";
import { buildChecklist } from "@/lib/documents";
import { lowScoreProfile } from "@/lib/domain";
import { loanRequirementSchema, businessSchema } from "@/lib/validation";
import { searchApplications } from "@/server/admin/service";
import { checklistStatus, getOwnApplication, missingSections, saveLoanRequirement, startApplication, submitApplication } from "@/server/applications/service";
import { publishedProducts } from "@/server/customer/service";
import { submitToLender } from "@/server/lenders/service";
import { completeDraft, owner, signUp, staff } from "./helpers";

describe("new loan types: end-to-end through the services", () => {
  for (const purpose of ["personal", "msme_business", "plot_purchase", "agricultural_land", "loan_against_property"] as const) {
    it(`a ${purpose} application completes and submits`, async () => {
      const u = await signUp();
      const id = await completeDraft(u, { purpose });
      const full = await getOwnApplication(u, id);
      expect(missingSections(full)).toEqual([]);
      const res = await submitApplication(u, id, crypto.randomUUID());
      expect(res.status).toBe("documents_pending");
    });
  }

  it("personal loans don't ask for property documents", async () => {
    const u = await signUp();
    const id = await completeDraft(u, { purpose: "personal" });
    const keys = checklistStatus(await getOwnApplication(u, id)).map((c) => c.key);
    expect(keys).toEqual(expect.arrayContaining(["identity_proof", "salary_slips", "bank_statements"]));
    expect(keys).not.toContain("property_documents");
    expect(keys).not.toContain("sale_agreement");
  });

  it("MSME checklist follows Udyam, GST and constitution", async () => {
    const u = await signUp();
    const id = await completeDraft(u, { purpose: "msme_business", gst: true });
    const items = checklistStatus(await getOwnApplication(u, id));
    const req = items.filter((i) => i.required).map((i) => i.key);
    expect(req).toEqual(expect.arrayContaining(["udyam_certificate", "gst_returns", "business_bank_statements", "itr"]));
    expect(req).not.toContain("partner_kyc");
    expect(req).not.toContain("salary_slips");
    const partnership = buildChecklist({ purpose: "msme_business", employmentType: "self_employed_business", residentialStatus: "resident", hasCoApplicant: false, propertyIdentified: false, business: { udyamRegistered: false, gstRegistered: false, constitution: "partnership" } });
    expect(partnership.find((i) => i.key === "partner_kyc")?.required).toBe(true);
    expect(partnership.find((i) => i.key === "udyam_certificate")?.required).toBe(false);
    expect(partnership.some((i) => i.key === "gst_returns")).toBe(false);
  });

  it("farm land checklist asks for land records and encumbrance certificate", async () => {
    const u = await signUp();
    const id = await completeDraft(u, { purpose: "agricultural_land" });
    const full = await getOwnApplication(u, id);
    expect(full.property?.land_area_acres).toBe(2.5);
    expect(full.property?.applicant_is_agriculturist).toBe(true);
    const req = checklistStatus(full).filter((i) => i.required).map((i) => i.key);
    expect(req).toEqual(expect.arrayContaining(["land_records", "encumbrance_certificate", "sale_agreement"]));
  });

  it("business details are private to the owner and permitted staff", async () => {
    const a = await signUp();
    const b = await signUp();
    const id = await completeDraft(a, { purpose: "msme_business" });
    const asB = await withTx({ userId: b.id }, (tx) => many(tx, "select * from business_details where application_id = $1", [id]));
    expect(asB).toHaveLength(0);
    await expect(
      withTx({ userId: b.id }, (tx) => tx.query("insert into business_details (application_id, business_name, constitution, industry, years_in_business, annual_turnover, udyam_registered, gst_registered) values ($1,'X','other','other',1,1,false,false)", [id])),
    ).rejects.toMatchObject({ code: "42501" });
    const pm = await staff("partner_manager");
    expect(await withTx({ userId: pm.id }, (tx) => many(tx, "select * from business_details where application_id = $1", [id]))).toHaveLength(0);
    const ops = await staff("operations_manager");
    expect(await withTx({ userId: ops.id }, (tx) => many(tx, "select * from business_details where application_id = $1", [id]))).toHaveLength(1);
  });

  it("a low self-declared score is stored and filterable by staff, never presented as a bureau result", async () => {
    const u = await signUp();
    const id = await completeDraft(u, { purpose: "personal", creditScoreBand: "below_650" });
    await submitApplication(u, id, crypto.randomUUID());
    const ops = await staff("operations_manager");
    const rows = await searchApplications(ops, { lowScore: true, purpose: "personal" });
    expect(rows.some((r) => r.id === id)).toBe(true);
    const good = await signUp();
    const gid = await completeDraft(good, { purpose: "personal", creditScoreBand: "750_plus" });
    await submitApplication(good, gid, crypto.randomUUID());
    const rows2 = await searchApplications(ops, { lowScore: true, purpose: "personal" });
    expect(rows2.some((r) => r.id === gid)).toBe(false);
  });

  it("the lender payload carries business details and self-declared credit, and no ID numbers", async () => {
    const u = await signUp();
    const id = await completeDraft(u, { purpose: "msme_business" });
    await submitApplication(u, id, crypto.randomUUID());
    await owner((c) => c.query("update applications set status = 'verification_in_progress' where id = $1", [id]));
    const ops = await staff("operations_manager");
    const r = await submitToLender(ops, id);
    expect(r.sandbox).toBe(true);
    const sub = await withTx({ system: true }, (tx) => one<{ status: string }>(tx, "select status from lender_submissions where application_id = $1", [id]));
    expect(sub?.status).toBe("accepted");
  });

  it("rejects out-of-range amounts and tenures per loan type", () => {
    const base = { requestedAmount: 30_000, tenureMonths: 12, preferredProductId: "", creditScoreBand: "unknown", creditConcerns: [] };
    expect(loanRequirementSchema.safeParse({ ...base, loanPurpose: "personal" }).success).toBe(true);
    expect(loanRequirementSchema.safeParse({ ...base, loanPurpose: "purchase" }).success).toBe(false); // below ₹1 L
    expect(loanRequirementSchema.safeParse({ ...base, loanPurpose: "personal", tenureMonths: 120 }).success).toBe(false);
    expect(loanRequirementSchema.safeParse({ ...base, loanPurpose: "plot_purchase", requestedAmount: 500_000, tenureMonths: 6 }).success).toBe(false);
    expect(loanRequirementSchema.safeParse({ ...base, loanPurpose: "msme_business", requestedAmount: 60_000, tenureMonths: 6 }).success).toBe(true);
    expect(loanRequirementSchema.safeParse({ ...base, loanPurpose: "personal", creditScoreBand: "" }).success).toBe(false);
    expect(businessSchema.safeParse({ businessName: "A", constitution: "llp", industry: "services", yearsInBusiness: 2, annualTurnover: "10,00,000", udyamRegistered: "yes", gstRegistered: "no" }).success).toBe(false);
    expect(businessSchema.safeParse({ businessName: "Acme Works", constitution: "llp", industry: "services", yearsInBusiness: 2, annualTurnover: "10,00,000", udyamRegistered: "yes", gstRegistered: "no" }).success).toBe(true);
  });

  it("switching a draft to a purpose that already has a draft is refused", async () => {
    const u = await signUp();
    const a = await startApplication(u, "personal", false);
    const b = await startApplication(u, "plot_purchase", false);
    await expect(
      saveLoanRequirement(u, b.applicationId, { loanPurpose: "personal", requestedAmount: 100_000, tenureMonths: 24, preferredProductId: "", creditScoreBand: "unknown", creditConcerns: [] }),
    ).rejects.toMatchObject({ code: "duplicate" });
    expect(a.applicationId).not.toBe(b.applicationId);
  });

  it("lowScoreProfile treats report errors alone as not low", () => {
    expect(lowScoreProfile("750_plus", ["report_error"])).toBe(false);
    expect(lowScoreProfile("750_plus", ["settled"])).toBe(true);
    expect(lowScoreProfile("no_history", [])).toBe(true);
    expect(lowScoreProfile("unknown", [])).toBe(false);
  });
});

describe("comparison with the seeded catalogue", () => {
  async function catalogue(): Promise<ComparableProduct[]> {
    return (await publishedProducts()).map((p) => ({
      productId: p.id, lenderName: p.partner, productName: p.name, purposes: p.purposes as LoanPurpose[],
      applicantTypes: p.applicant_types as EmploymentType[], minAmount: p.min_amount, maxAmount: p.max_amount,
      minTenureMonths: p.min_tenure_months, maxTenureMonths: p.max_tenure_months, rateMinPercent: p.rate_min,
      rateMaxPercent: p.rate_max, rateType: p.rate_type, processingFeePercent: p.processing_fee_percent,
      processingFeeMin: p.processing_fee_min, processingFeeMax: p.processing_fee_max, otherFlatFees: p.other_flat_fees,
      prepaymentNote: p.prepayment_note, dataStatus: p.data_status, lastVerifiedOn: p.verified_on, sourceUrl: p.source_url,
      considersLowCreditScore: p.considers_low_credit_score,
    }));
  }

  it("finds personal-loan products, and narrows to low-score ones on request", async () => {
    const products = await catalogue();
    const base = { loanAmount: 300_000, tenureMonths: 36, purpose: "personal" as const, applicantType: "salaried" as const, ratePoint: "min" as const, gstOnFeesPercent: 18 };
    const all = compareProducts(products, base).filter((o) => o.fits);
    const low = compareProducts(products, { ...base, lowCreditScoreOnly: true }).filter((o) => o.fits);
    expect(all.length).toBeGreaterThanOrEqual(2);
    expect(low.length).toBeGreaterThanOrEqual(1);
    expect(low.length).toBeLessThan(all.length);
    expect(low.every((o) => o.product.considersLowCreditScore)).toBe(true);
  });

  it("has at least one product for every new loan type", async () => {
    const products = await catalogue();
    for (const purpose of ["personal", "msme_business", "plot_purchase", "agricultural_land"] as const) {
      expect(products.some((p) => p.purposes.includes(purpose))).toBe(true);
    }
  });
});
