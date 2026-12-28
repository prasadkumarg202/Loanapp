import type { LoanPurpose } from "@loanapp/finance";

/** Minimised payload sent to a lender: no documents inline, no ID numbers. */
export interface LenderApplicationPayload {
  platformReference: string;
  loanPurpose: LoanPurpose;
  requestedAmount: number;
  tenureMonths: number;
  applicant: {
    fullName: string;
    dateOfBirth: string;
    phone: string;
    email: string | null;
    city: string;
    state: string;
    pincode: string | null;
    residentialStatus: "resident" | "nri";
  };
  income: { employmentType: string; monthlyNetIncome: number; otherMonthlyIncome: number }[];
  existingMonthlyEmis: number;
  property: { identified: boolean; type: string | null; city: string | null; estimatedValue: number | null; downPayment: number; landAreaAcres: number | null } | null;
  /** Personal loans only. */
  loanUse: string | null;
  /** MSME loans only. */
  business: {
    name: string; constitution: string; industry: string; yearsInBusiness: number; annualTurnover: number;
    annualNetProfit: number | null; udyamRegistered: boolean; gstRegistered: boolean; collateralAvailable: boolean;
  } | null;
  /** What the applicant told us. Not a bureau result. */
  selfDeclaredCredit: { band: string | null; concerns: string[] };
  coApplicantCount: number;
  consentReference: string;
}

export interface CallContext {
  correlationId: string;
  idempotencyKey?: string;
}

export interface SubmitResult {
  accepted: boolean;
  externalReference: string | null;
  message: string;
}

export interface LenderStatusEvent {
  externalEventId: string;
  externalReference: string;
  lenderStatus: string;
  message: string | null;
  occurredAt: string;
}

export interface HealthResult {
  ok: boolean;
  latencyMs: number;
  detail: string;
}

export interface LenderAdapter {
  readonly key: string;
  readonly isSandbox: boolean;
  submitApplication(payload: LenderApplicationPayload, ctx: CallContext): Promise<SubmitResult>;
  getStatus(externalReference: string, ctx: CallContext): Promise<LenderStatusEvent | null>;
  submitDocument(externalReference: string, doc: { docType: string; filename: string; bytes: Buffer }, ctx: CallContext): Promise<{ accepted: boolean }>;
  /** Verifies the signature over the RAW body and parses it. Throws on failure. */
  parseWebhook(rawBody: string, headers: Headers): LenderStatusEvent;
  healthCheck(): Promise<HealthResult>;
}

export class LenderError extends Error {
  constructor(
    message: string,
    public readonly code: "timeout" | "rate_limited" | "validation" | "unavailable" | "rejected" | "auth" | "unknown",
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = "LenderError";
  }
}

/** Map lender vocabulary onto platform statuses. Unknown statuses are recorded but not applied. */
export const LENDER_STATUS_MAP: Record<string, string> = {
  received: "submitted_to_lender",
  under_review: "lender_review",
  info_required: "additional_info_requested",
  sanctioned: "approved",
  rejected: "declined",
  disbursed: "disbursed",
};
