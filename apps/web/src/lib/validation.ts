import { z } from "zod";
import { INDIAN_STATES } from "./domain";

/** Accepts "50,00,000", "₹ 5000" etc. — strips grouping before coercion. */
const stripMoney = (v: unknown) => (typeof v === "string" ? v.replace(/[,\s₹]/g, "") : v);
const money = (label: string, max = 1_000_000_000) =>
  z.preprocess(stripMoney, z.coerce
    .number({ error: `Enter ${label}` })
    .refine((n) => Number.isFinite(n), `Enter ${label}`)
    .min(0, `${label[0]!.toUpperCase()}${label.slice(1)} can't be negative`)
    .max(max, `That looks too large for ${label}`));

const name = z
  .string()
  .trim()
  .min(2, "Enter the full name")
  .max(120, "Name is too long")
  .regex(/^[\p{L}\p{M} .'-]+$/u, "Use letters, spaces, dots and hyphens only");

const pincode = z.string().trim().regex(/^[1-9][0-9]{5}$/, "Enter a 6-digit PIN code");
const optionalPincode = z.union([z.literal(""), pincode]).optional();

const dob = z.iso.date("Enter a valid date").refine((d) => {
  const age = (Date.now() - new Date(d).getTime()) / (365.25 * 864e5);
  return age >= 18 && age <= 80;
}, "Applicant must be between 18 and 80 years old");

export const purposeSchema = z.enum([
  "purchase", "construction", "plot_construction", "renovation", "balance_transfer", "top_up", "loan_against_property",
]);
export const employmentSchema = z.enum(["salaried", "self_employed_professional", "self_employed_business", "nri_salaried"]);

export const phoneSchema = z.object({
  phone: z.string().trim().regex(/^(\+?91[\s-]?)?0?[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number"),
});

export const otpSchema = z.object({
  challengeId: z.uuid(),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export const basicDetailsSchema = z.object({
  fullName: name,
  dateOfBirth: dob,
  email: z.union([z.literal(""), z.email("Enter a valid email address")]).optional(),
  residentialStatus: z.enum(["resident", "nri"]),
  city: z.string().trim().min(2, "Enter your city").max(80),
  state: z.enum(INDIAN_STATES as [string, ...string[]], { error: "Choose a state" }),
  pincode: optionalPincode,
});

export const incomeSchema = z.object({
  employmentType: employmentSchema,
  employerOrBusiness: z.string().trim().min(2, "Enter the employer or business name").max(150),
  monthlyNetIncome: money("monthly net income", 100_000_000).refine((n) => n > 0, "Enter monthly net income"),
  otherMonthlyIncome: money("other income", 100_000_000).default(0),
  yearsInCurrentWork: z.coerce.number().min(0, "Can't be negative").max(60, "Check the number of years"),
});

export const liabilityItemSchema = z.object({
  liabilityType: z.enum(["home_loan", "car_loan", "personal_loan", "credit_card", "education_loan", "business_loan", "other"]),
  lenderName: z.string().trim().max(100).optional(),
  monthlyEmi: money("the EMI", 10_000_000),
  outstandingAmount: money("outstanding amount").default(0),
});
export const liabilitiesSchema = z.object({ items: z.array(liabilityItemSchema).max(15, "Up to 15 loans can be listed") });

export const loanRequirementSchema = z.object({
  loanPurpose: purposeSchema,
  requestedAmount: money("the loan amount").refine((n) => n >= 100_000, "Minimum loan amount is ₹1,00,000"),
  tenureMonths: z.coerce.number().int("Whole months only").min(12, "At least 12 months").max(360, "At most 30 years"),
  preferredProductId: z.union([z.literal(""), z.uuid()]).optional(),
});

export const propertySchema = z
  .object({
    propertyIdentified: z.enum(["yes", "no"]),
    propertyType: z.enum(["apartment", "independent_house", "villa", "plot", "commercial", "other"]).optional(),
    constructionStage: z.enum(["ready", "under_construction", "plot_only", "existing_home"]).optional(),
    sellerType: z.enum(["builder", "resale", "development_authority", "self_construction", "not_applicable"]).optional(),
    city: z.string().trim().max(80).optional(),
    state: z.union([z.literal(""), z.enum(INDIAN_STATES as [string, ...string[]])]).optional(),
    pincode: optionalPincode,
    estimatedValue: z.preprocess(stripMoney, z.coerce.number().min(0).max(1_000_000_000)).optional(),
    downPayment: money("down payment").default(0),
  })
  .superRefine((v, ctx) => {
    if (v.propertyIdentified === "yes") {
      if (!v.propertyType) ctx.addIssue({ code: "custom", path: ["propertyType"], message: "Choose the property type" });
      if (!v.city) ctx.addIssue({ code: "custom", path: ["city"], message: "Enter the property's city" });
      if (!v.estimatedValue || v.estimatedValue <= 0) ctx.addIssue({ code: "custom", path: ["estimatedValue"], message: "Enter the property value" });
    }
    if (v.estimatedValue && v.downPayment > v.estimatedValue) {
      ctx.addIssue({ code: "custom", path: ["downPayment"], message: "Down payment can't exceed the property value" });
    }
  });

export const coApplicantSchema = z.object({
  fullName: name,
  relationship: z.enum(["spouse", "parent", "child", "sibling", "other"]),
  dateOfBirth: dob,
  employmentType: z.union([employmentSchema, z.literal("not_earning")]),
  monthlyNetIncome: money("monthly income").default(0),
  existingMonthlyEmis: money("existing EMIs").default(0),
});
export const coApplicantsSchema = z.object({
  hasCoApplicant: z.enum(["yes", "no"]),
  people: z.array(coApplicantSchema).max(3, "Up to 3 co-applicants"),
});

export const CONSENTS = {
  data_processing: {
    version: "2026-10-v1",
    text: "I agree that my information will be processed to assess and route my home loan application, as described in the Privacy Policy.",
    required: true,
  },
  share_with_lender: {
    version: "2026-10-v1",
    text: "I agree that my application details and documents may be shared with the lender I choose, or with the lender partner shown at submission, for the purpose of processing my application.",
    required: true,
  },
  contact: {
    version: "2026-10-v1",
    text: "I agree to be contacted by SMS and email about this application. Optional reminders are controlled separately in Settings.",
    required: true,
  },
  accuracy: {
    version: "2026-10-v1",
    text: "The information I have given is true and complete to the best of my knowledge.",
    required: true,
  },
} as const;
export type ConsentType = keyof typeof CONSENTS;

export const reviewSchema = z.object({
  consents: z.array(z.enum(Object.keys(CONSENTS) as [ConsentType, ...ConsentType[]])),
});

export const ticketSchema = z.object({
  category: z.enum(["application", "documents", "eligibility", "technical", "complaint", "other"]),
  subject: z.string().trim().min(3, "Add a short subject").max(200),
  body: z.string().trim().min(5, "Tell us a little more").max(5000),
  applicationId: z.union([z.literal(""), z.uuid()]).optional(),
});

export type FieldErrors = Record<string, string>;

export function fieldErrors(err: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const i of err.issues) {
    const k = i.path.join(".") || "_form";
    if (!out[k]) out[k] = i.message;
  }
  return out;
}
