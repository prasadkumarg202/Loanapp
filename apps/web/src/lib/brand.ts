/**
 * Brand configuration. "LoanApp" is a placeholder: set NEXT_PUBLIC_BRAND_NAME
 * and NEXT_PUBLIC_SITE_URL to rebrand without code changes.
 */
export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME || "LoanApp",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@example.com",
  grievanceEmail: process.env.NEXT_PUBLIC_GRIEVANCE_EMAIL || "grievance@example.com",
  supportPhone: process.env.NEXT_PUBLIC_SUPPORT_PHONE || "9108169600",
  legalEntity: process.env.NEXT_PUBLIC_LEGAL_ENTITY || "[Registered company name]",
  locale: "en-IN",
  currency: "INR",
  timeZone: "Asia/Kolkata",
} as const;
