import pg from "pg";
import { TEST_ENV } from "./env";
import { dbOptionsFromEnv, sessionSetup } from "@loanapp/db";
import { requestOtp, verifyOtp } from "@/server/auth/otp";
import type { Actor } from "@/server/applications/service";

let n = 0;
/** A fresh, unique Indian mobile per call (7xxxxxxxxx range, never the seeded demo numbers). */
export function uniquePhone(): string {
  n += 1;
  return `7${String(Date.now() % 1e6).padStart(6, "0")}${String(n).padStart(3, "0")}`.slice(0, 10);
}

export async function signUp(phone = uniquePhone()): Promise<Actor & { phone: string; token: string }> {
  const r = await requestOtp(phone, null);
  if (!r.ok || !r.devCode) throw new Error(`OTP request failed: ${JSON.stringify(r)}`);
  const v = await verifyOtp(r.challengeId, r.devCode, "vitest");
  if (!v.ok) throw new Error(`OTP verify failed: ${v.error}`);
  return { id: v.userId, roles: [], phone: `+91${phone}`, token: v.sessionToken! };
}

/** Owner connection for test-only setup that bypasses RLS (granting roles, ageing rows). */
export async function owner<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: TEST_ENV.DATABASE_OWNER_URL });
  await c.connect();
  // On single-role hosts RLS applies to the owner too; test setup acts as a trusted job.
  await c.query(sessionSetup(dbOptionsFromEnv()));
  await c.query("select set_config('app.system', 'on', false)");
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

export async function staff(role: string): Promise<Actor & { phone: string }> {
  const u = await signUp();
  await owner((c) => c.query("insert into user_roles (user_id, role) values ($1, $2)", [u.id, role]));
  return { ...u, roles: [role] };
}

export const PDF = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");
export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
export const EICAR = Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");

import {
  markDocumentsStepSeen,
  recordConsents,
  saveBasicDetails,
  saveBusiness,
  saveCoApplicants,
  saveIncome,
  saveLiabilities,
  saveLoanRequirement,
  saveLoanUse,
  saveProperty,
  startApplication,
} from "@/server/applications/service";
import type { LoanPurpose } from "@loanapp/finance";

/** Walks a customer through steps 2–9 with synthetic data. Returns the application id. */
export async function completeDraft(
  user: Actor & { phone: string },
  opts: { coApplicant?: boolean; purpose?: LoanPurpose; creditScoreBand?: "750_plus" | "below_650" | "no_history"; gst?: boolean } = {},
): Promise<string> {
  const purpose = opts.purpose ?? "purchase";
  const { applicationId: id } = await startApplication(user, purpose, true);
  const business = purpose === "msme_business";
  await saveBasicDetails(user, id, { fullName: "Test Applicant", dateOfBirth: "1990-05-01", email: "", residentialStatus: "resident", city: "Hyderabad", state: "Telangana", pincode: "500001" });
  await saveIncome(user, id, business
    ? { employmentType: "self_employed_business", employerOrBusiness: "Test Traders", monthlyNetIncome: 90000, otherMonthlyIncome: 0, yearsInCurrentWork: 6 }
    : { employmentType: "salaried", employerOrBusiness: "Example Pvt Ltd", monthlyNetIncome: 150000, otherMonthlyIncome: 0, yearsInCurrentWork: 4 });
  await saveLiabilities(user, id, { items: [{ liabilityType: "car_loan", lenderName: "", monthlyEmi: 12000, outstandingAmount: 300000 }] });
  const short = purpose === "personal" || business;
  await saveLoanRequirement(user, id, {
    loanPurpose: purpose,
    requestedAmount: purpose === "personal" ? 300000 : business ? 1500000 : 5000000,
    tenureMonths: short ? 36 : 240,
    preferredProductId: "",
    creditScoreBand: opts.creditScoreBand ?? "750_plus",
    creditConcerns: [],
  });
  if (purpose === "personal") {
    await saveLoanUse(user, id, { loanUse: "medical" });
  } else if (business) {
    await saveBusiness(user, id, { businessName: "Test Traders", constitution: "proprietorship", industry: "trading", yearsInBusiness: 6, annualTurnover: 4000000, annualNetProfit: 900000, udyamRegistered: "yes", gstRegistered: opts.gst ? "yes" : "no", collateralAvailable: "no" });
  } else {
    const land = purpose === "agricultural_land";
    await saveProperty(user, id, {
      propertyIdentified: "yes",
      propertyType: land ? "agricultural_land" : purpose === "plot_purchase" ? "plot" : "apartment",
      constructionStage: land || purpose === "plot_purchase" ? "plot_only" : "ready",
      sellerType: land || purpose === "plot_purchase" ? "resale" : "builder",
      city: "Hyderabad", state: "Telangana", pincode: "", estimatedValue: 7000000, downPayment: 2000000,
      landAreaAcres: land ? 2.5 : "", applicantIsAgriculturist: land ? "yes" : "",
    });
  }
  await saveCoApplicants(user, id, opts.coApplicant
    ? { hasCoApplicant: "yes", people: [{ fullName: "Co Applicant", relationship: "spouse", dateOfBirth: "1992-02-02", employmentType: "salaried", monthlyNetIncome: 80000, existingMonthlyEmis: 0 }] }
    : { hasCoApplicant: "no", people: [] });
  await markDocumentsStepSeen(user, id);
  await recordConsents(user, id, ["data_processing", "share_with_lender", "contact", "accuracy"], null, "vitest");
  return id;
}
