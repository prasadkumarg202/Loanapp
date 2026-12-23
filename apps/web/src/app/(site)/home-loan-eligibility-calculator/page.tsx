import { EligibilityCalculator } from "@/components/calc/EligibilityCalculator";
import { Container, PageHeader } from "@/components/ui";

export const metadata = {
  title: "Home loan eligibility calculator",
  description: "Estimate how much home loan your income can support, with every assumption shown. No credit check, no documents.",
  alternates: { canonical: "/home-loan-eligibility-calculator" },
};

export default function Page() {
  return (
    <Container className="py-12">
      <PageHeader title="How much can I borrow?" lead="An indicative estimate from your income, existing EMIs and the property you have in mind. Every step of the working is shown." />
      <div className="mt-8"><EligibilityCalculator /></div>
    </Container>
  );
}
