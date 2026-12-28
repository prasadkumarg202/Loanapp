/**
 * Brand configuration. "LoanApp" is a placeholder: set NEXT_PUBLIC_BRAND_NAME
 * and NEXT_PUBLIC_SITE_URL to rebrand without code changes.
 */
export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME || "LoanApp",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@example.com",
  grievanceEmail: process.env.NEXT_PUBLIC_GRIEVANCE_EMAIL || "grievance@example.com",
  supportPhone: process.env.NEXT_PUBLIC_SUPPORT_PHONE || "7975327478",
  /** WhatsApp Business number (10-digit Indian mobile or with +country code). */
  whatsapp: process.env.NEXT_PUBLIC_WHATSAPP || process.env.NEXT_PUBLIC_SUPPORT_PHONE || "7975327478",
  legalEntity: process.env.NEXT_PUBLIC_LEGAL_ENTITY || "[Registered company name]",
  locale: "en-IN",
  currency: "INR",
  timeZone: "Asia/Kolkata",
} as const;

/** wa.me chat link for the WhatsApp Business number, with an optional prefilled message. */
export function whatsappLink(text?: string): string | null {
  const digits = brand.whatsapp.replace(/\D/g, "");
  if (!digits) return null;
  const intl = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${intl}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
