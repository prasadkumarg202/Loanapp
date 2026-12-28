import { DownPaymentPlanner, PropertyCostPlanner } from "@/components/calc/Planners";
import { Container, PageHeader } from "@/components/ui";
import { seoMetadata } from "@/server/seo/metadata";

export function generateMetadata() {
  return seoMetadata("/planners");
}

export default function Page() {
  return (
    <Container className="space-y-16 py-12">
      <section>
        <PageHeader title="What the home will really cost" lead="The price on the agreement is only part of it. Add the charges a loan won't cover." />
        <div className="mt-8"><PropertyCostPlanner /></div>
      </section>
      <section id="down-payment">
        <PageHeader title="Saving for the down payment" lead="How long your current savings plan takes, and what it would take to get there sooner." />
        <div className="mt-8"><DownPaymentPlanner /></div>
      </section>
    </Container>
  );
}
