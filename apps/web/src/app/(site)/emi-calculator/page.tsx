import { EmiCalculator } from "@/components/calc/EmiCalculator";
import { Container, PageHeader } from "@/components/ui";

export const metadata = {
  title: "Home loan EMI calculator with amortization schedule",
  description: "Calculate your home loan EMI, total interest and repayment, see the year-by-year schedule, test a prepayment, and download the schedule as CSV.",
  alternates: { canonical: "/emi-calculator" },
};

const clamp = (v: string | undefined, min: number, max: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : d;
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <Container className="py-12">
      <PageHeader title="EMI calculator" lead="Your monthly instalment, the interest you'll pay over the loan, and how each year splits between principal and interest." />
      <div className="mt-8">
        <EmiCalculator initial={{ amount: clamp(sp.amount, 100_000, 100_000_000, 5_000_000), rate: clamp(sp.rate, 0, 30, 8.75), years: clamp(sp.years, 1, 40, 20) }} />
      </div>
    </Container>
  );
}
