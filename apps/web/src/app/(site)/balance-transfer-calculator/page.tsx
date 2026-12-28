import { BalanceTransferCalculator } from "@/components/calc/BalanceTransferCalculator";
import { Container, PageHeader } from "@/components/ui";
import { seoMetadata } from "@/server/seo/metadata";

export function generateMetadata() {
  return seoMetadata("/balance-transfer-calculator");
}

export default function Page() {
  return (
    <Container className="py-12">
      <PageHeader title="Balance transfer calculator" lead="A lower rate only helps if the interest you save is more than the cost of switching. This works out both." />
      <div className="mt-8"><BalanceTransferCalculator /></div>
    </Container>
  );
}
