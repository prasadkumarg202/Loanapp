import Link from "next/link";
import { Container, PageHeader } from "@/components/ui";
import { seoMetadata } from "@/server/seo/metadata";

export function generateMetadata() {
  return seoMetadata("/calculators");
}

const tools = [
  ["EMI calculator", "/emi-calculator", "Monthly EMI, total interest, full amortization schedule and a prepayment simulator."],
  ["Eligibility estimate", "/home-loan-eligibility-calculator", "How much your income supports for a home, plot, farm land, property or personal loan."],
  ["Balance transfer", "/balance-transfer-calculator", "Whether switching lenders pays off after the cost of switching."],
  ["Property cost planner", "/planners", "The all-in cost of buying, and the cash you need besides the loan."],
  ["Down payment planner", "/planners#down-payment", "How long it takes to save, and what to save each month."],
  ["Compare lenders", "/compare-home-loans", "Every product priced on your amount and tenure, fees included. Filter for lenders that consider low credit scores."],
];

export default function Page() {
  return (
    <Container className="py-12">
      <PageHeader title="Calculators" lead="Work out the numbers before you talk to a lender." />
      <ul className="mt-8 grid gap-x-10 md:grid-cols-2">
        {tools.map(([t, h, d]) => (
          <li key={h} className="border-b border-line py-5">
            <Link href={h!} className="font-display text-lg font-semibold text-ink">{t}</Link>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </li>
        ))}
      </ul>
    </Container>
  );
}
