import type { ApplicationStatus } from "@/lib/domain";
import type { StatusSource } from "@loanapp/db";

/**
 * Allowed transitions by who triggers them. Lender-only statuses are also
 * blocked at the database level by a trigger.
 */
const T: Record<StatusSource, Partial<Record<ApplicationStatus, ApplicationStatus[]>>> = {
  customer: {
    draft: ["submitted"],
    submitted: ["withdrawal_requested"],
    documents_pending: ["withdrawal_requested"],
    documents_received: ["withdrawal_requested"],
    verification_in_progress: ["withdrawal_requested"],
    submitted_to_lender: ["withdrawal_requested"],
    lender_review: ["withdrawal_requested"],
    additional_info_requested: ["withdrawal_requested"],
    approved: ["withdrawal_requested"],
  },
  platform: {
    submitted: ["documents_pending", "documents_received"],
    documents_pending: ["documents_received"],
    documents_received: ["documents_pending"],
    additional_info_requested: ["documents_received", "documents_pending"],
    verification_in_progress: ["submitted_to_lender", "documents_pending"],
  },
  staff: {
    submitted: ["documents_pending", "verification_in_progress", "additional_info_requested"],
    documents_pending: ["documents_received", "additional_info_requested"],
    documents_received: ["verification_in_progress", "documents_pending", "additional_info_requested"],
    verification_in_progress: ["documents_pending", "additional_info_requested"],
    additional_info_requested: ["verification_in_progress", "documents_pending"],
    withdrawal_requested: ["withdrawn"],
  },
  lender: {
    submitted_to_lender: ["lender_review", "additional_info_requested", "approved", "declined"],
    lender_review: ["additional_info_requested", "approved", "declined"],
    additional_info_requested: ["lender_review", "approved", "declined"],
    approved: ["disbursed", "declined"],
  },
};

export function canTransition(source: StatusSource, from: ApplicationStatus, to: ApplicationStatus): boolean {
  return T[source][from]?.includes(to) ?? false;
}

export function staffNextStatuses(from: ApplicationStatus): ApplicationStatus[] {
  return T.staff[from] ?? [];
}
