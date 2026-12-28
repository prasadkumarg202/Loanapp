import { brand } from "@/lib/brand";
import { GUIDES } from "./guides";
import { PAGES } from "./pages";

/** Built-in defaults for every public, indexable page. The admin SEO panel overrides these per path. */
export interface SeoPageDefault {
  path: string;
  label: string;
  group: "Main pages" | "Calculators and tools" | "Loan pages" | "Guides";
  title: string;
  description: string;
  /** Plain text of the page used by the SEO checker. */
  text: string;
  /** True when `text` is the page's full text (content pages, guides); false when it's only a summary. */
  textIsComplete?: boolean;
}

const MAIN: SeoPageDefault[] = [
  { path: "/", group: "Main pages", label: "Home", title: `${brand.name} — Compare and apply for home loans in India`, description: "Estimate EMI and eligibility, compare home loan offers on the same assumptions, and apply through one guided, trackable application.", text: "Compare and apply for home loans, plot loans, loan against property, personal and MSME business loans in India." },
  { path: "/loans", group: "Main pages", label: "Loans", title: "Loans", description: "Home, plot, farm land, property, personal and MSME business loans. Compare lenders on the same numbers and apply once.", text: "Loans: home, plot, farm land, property, personal and MSME business loans." },
  { path: "/compare-home-loans", group: "Main pages", label: "Compare loans", title: "Compare loans", description: "Compare home, plot, property, personal and business loan offers on the same amount, tenure and fee assumptions. See EMI, total interest, fees and total cost side by side.", text: "Compare loan offers: EMI, total interest, fees and total cost side by side." },
  { path: "/interest-rates-and-charges", group: "Main pages", label: "Interest rates and charges", title: "Interest rates and charges", description: "Published rate ranges and fees for the products listed on this platform, each with its data status and verification date.", text: "Interest rates and charges for home loans and other loans." },
  { path: "/home-loan-documents", group: "Main pages", label: "Documents checklist", title: "Loan documents checklist", description: "The documents you'll need for a home, plot, farm land, personal or MSME business loan, tailored to your situation.", text: "Loan documents checklist for home loans and other loans." },
  { path: "/guides", group: "Main pages", label: "Guides", title: "Home loan guides", description: "Plain-language guides to home loan terms, rates, credit scores, fees, prepayment and buying your first home.", text: "Home loan guides." },
  { path: "/contact", group: "Main pages", label: "Contact", title: "Contact and support", description: `How to reach ${brand.name} support, raise a request, or make a complaint.`, text: "Contact and support." },
];

const TOOLS: SeoPageDefault[] = [
  { path: "/calculators", group: "Calculators and tools", label: "All calculators", title: "Home loan calculators", description: "EMI, eligibility, balance transfer, prepayment, property cost and down payment calculators.", text: "Home loan calculators." },
  { path: "/emi-calculator", group: "Calculators and tools", label: "EMI calculator", title: "Home loan EMI calculator with amortization schedule", description: "Calculate your home loan EMI, total interest and repayment, see the year-by-year schedule, test a prepayment, and download the schedule as CSV.", text: "Home loan EMI calculator with amortization schedule." },
  { path: "/home-loan-eligibility-calculator", group: "Calculators and tools", label: "Eligibility calculator", title: "Loan eligibility calculator", description: "Estimate how much you can borrow for a home, plot, farm land, property-backed or personal loan, with every assumption shown. No credit check.", text: "Loan eligibility calculator." },
  { path: "/balance-transfer-calculator", group: "Calculators and tools", label: "Balance transfer calculator", title: "Home loan balance transfer calculator", description: "See whether moving your home loan to a lower rate saves money after processing fees, legal charges and other switching costs.", text: "Home loan balance transfer calculator." },
  { path: "/planners", group: "Calculators and tools", label: "Cost and down payment planners", title: "Property cost and down payment planners", description: "Add up the full cost of buying a home — stamp duty, registration, GST, fees, interiors — and plan how long it takes to save the down payment.", text: "Property cost and down payment planners." },
];

function pageText(p: { title: string; summary: string; body?: unknown[] }): string {
  const parts: string[] = [p.title, p.summary];
  for (const b of (p.body ?? []) as Record<string, unknown>[]) {
    for (const v of Object.values(b)) {
      if (typeof v === "string") parts.push(v);
      else if (Array.isArray(v)) parts.push(...v.filter((x): x is string => typeof x === "string"));
    }
  }
  return parts.join("\n");
}

export const SEO_PAGE_DEFAULTS: SeoPageDefault[] = [
  ...MAIN.map((p) => ({ ...p, textIsComplete: false })),
  ...TOOLS.map((p) => ({ ...p, textIsComplete: false })),
  ...Object.values(PAGES).map((p) => ({ path: `/${p.slug}`, group: "Loan pages" as const, label: p.title, title: p.title, description: p.summary, text: pageText(p), textIsComplete: true })),
  ...GUIDES.map((g) => ({ path: `/guides/${g.slug}`, group: "Guides" as const, label: g.title, title: g.title, description: g.summary, text: pageText(g), textIsComplete: true })),
];

export const seoDefaultFor = (path: string) => SEO_PAGE_DEFAULTS.find((p) => p.path === path);

/** Top-level paths a keyword landing page may not take. */
export const RESERVED_SLUGS = new Set([
  "account", "admin", "api", "apply", "login", "r", "guides", "loans", "calculators", "planners", "contact", "compare-home-loans",
  "interest-rates-and-charges", "home-loan-documents", "emi-calculator", "home-loan-eligibility-calculator", "balance-transfer-calculator",
  "sitemap", "robots", "indexnow-key", "_next", "favicon", ...Object.keys(PAGES),
]);
