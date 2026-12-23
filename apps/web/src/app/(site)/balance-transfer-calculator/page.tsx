import { BalanceTransferCalculator } from "@/components/calc/BalanceTransferCalculator";
import { Container, PageHeader } from "@/components/ui";

export const metadata = {
  title: "Home loan balance transfer calculator",
  description: "See whether moving your home loan to a lower rate saves money after processing fees, legal charges and other switching costs.",
  alternates: { canonical: "/balance-transfer-calculator" },
};

export default function Page() {
  return (
    <Container className="py-12">
      <PageHeader title="Balance transfer calculator" lead="A lower rate only helps if the interest you save is more than the cost of switching. This works out both." />
      <div className="mt-8"><BalanceTransferCalculator /></div>
    </Container>
  );
}
