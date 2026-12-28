import type { StaffRole } from "@/lib/domain";

/**
 * Application-level permission map. Postgres RLS is the hard boundary; this
 * map decides what the UI offers and is checked again in every server action.
 */
export const PERMISSIONS = {
  "admin.dashboard": ["super_admin", "operations_manager", "loan_officer", "document_reviewer", "partner_manager", "support_agent", "auditor", "seo_manager"],
  "applications.view": ["super_admin", "operations_manager", "loan_officer", "document_reviewer", "support_agent", "auditor"],
  "applications.edit": ["super_admin", "operations_manager", "loan_officer"],
  "applications.assign": ["super_admin", "operations_manager"],
  "applications.submit_to_lender": ["super_admin", "operations_manager", "loan_officer"],
  "applications.notes": ["super_admin", "operations_manager", "loan_officer", "document_reviewer"],
  "documents.view": ["super_admin", "operations_manager", "loan_officer", "document_reviewer", "auditor"],
  "documents.review": ["super_admin", "operations_manager", "document_reviewer"],
  "lenders.manage": ["super_admin", "partner_manager"],
  "lenders.view": ["super_admin", "operations_manager", "partner_manager", "auditor"],
  "tickets.manage": ["super_admin", "operations_manager", "support_agent"],
  "tickets.view": ["super_admin", "operations_manager", "support_agent", "auditor"],
  "audit.view": ["super_admin", "operations_manager", "auditor"],
  "reports.export": ["super_admin", "operations_manager"],
  "users.manage": ["super_admin"],
  "integrations.view": ["super_admin", "operations_manager", "auditor"],
  "sandbox.simulate": ["super_admin", "operations_manager"],
  "seo.manage": ["super_admin", "seo_manager"],
  "users.stats": ["super_admin", "operations_manager", "auditor"],
} as const satisfies Record<string, readonly StaffRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(roles: readonly string[], permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly string[]).some((r) => roles.includes(r));
}
