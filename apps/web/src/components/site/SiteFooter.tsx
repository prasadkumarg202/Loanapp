import Link from "next/link";
import { brand } from "@/lib/brand";
import { Container } from "@/components/ui";
import { Logo } from "./Logo";

const groups = [
  { title: "Loans", links: [["All loans", "/loans"], ["Home loans", "/home-loans"], ["Plot loans", "/plot-loans"], ["Farm land loans", "/agricultural-land-loans"], ["Loan against property", "/loan-against-property"], ["Personal loans", "/personal-loans"], ["MSME business loans", "/msme-business-loans"], ["Low credit score", "/low-credit-score-loans"]] },
  { title: "Tools", links: [["EMI calculator", "/emi-calculator"], ["Eligibility", "/home-loan-eligibility-calculator"], ["Balance transfer", "/balance-transfer-calculator"], ["Cost and savings planners", "/planners"], ["Compare lenders", "/compare-home-loans"]] },
  { title: "Help", links: [["First-time buyers", "/first-time-homebuyer-guide"], ["Salaried", "/salaried-applicants"], ["Self-employed", "/self-employed-applicants"], ["NRI", "/nri-applicants"], ["Documents checklist", "/home-loan-documents"], ["Rates and charges", "/interest-rates-and-charges"], ["FAQ", "/faq"]] },
  { title: "Company", links: [["Contact and support", "/contact"], ["Grievance redressal", "/grievance-redressal"], ["Partner with us", "/partner-with-us"], ["How we earn", "/how-we-earn"], ["Privacy policy", "/privacy-policy"], ["Terms", "/terms"]] },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line bg-canvas">
      <Container className="grid gap-10 py-12 md:grid-cols-[1.3fr_repeat(4,1fr)]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-sm text-muted">
            {brand.name} helps you compare and apply for home, property, personal and business loans. We are not a lender; lending decisions are made only by the lender you apply to.
          </p>
        </div>
        {groups.map((g) => (
          <nav key={g.title} aria-label={g.title}>
            <p className="mb-3 text-sm font-semibold text-ink">{g.title}</p>
            <ul className="space-y-2 text-sm">
              {g.links.map(([label, href]) => (
                <li key={href}><Link href={href!} className="text-ink-soft">{label}</Link></li>
              ))}
            </ul>
          </nav>
        ))}
      </Container>
      <div className="border-t border-line">
        <Container className="py-5 text-xs text-muted">
          © {new Date().getFullYear()} {brand.legalEntity}. Lender names appear only where an agreement permits it. Illustrative data is labelled as such. Calculations are estimates, not offers of credit.
        </Container>
      </div>
    </footer>
  );
}
