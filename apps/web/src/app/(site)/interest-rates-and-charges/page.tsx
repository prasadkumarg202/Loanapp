import Link from "next/link";
import { formatINR } from "@loanapp/finance";
import { Badge, Container, Notice, PageHeader, Panel } from "@/components/ui";
import { purposeLabel } from "@/lib/domain";
import { publishedProducts } from "@/server/customer/service";
import { GUIDES } from "@/content/guides";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Interest rates and charges",
  description: "Published rate ranges and fees for the products listed on this platform, each with its data status and verification date.",
  alternates: { canonical: "/interest-rates-and-charges" },
};

export default async function Page() {
  const products = await publishedProducts().catch(() => null);
  const charges = GUIDES.find((g) => g.slug === "processing-fees-and-charges")!;
  return (
    <Container className="py-12">
      <PageHeader title="Interest rates and charges" lead="Every rate shown here carries its source and the date it was checked. Rates without a source are labelled." />
      <div className="mt-8 space-y-6">
        <Notice tone="warn" title="No live lender rates yet">
          The products below are fictional demonstration data with illustrative rates. Real rates appear only once a lender authorises us and we&apos;ve verified them against the lender&apos;s published source.
        </Notice>
        {!products ? (
          <Notice tone="danger">Rates couldn&apos;t be loaded. Please refresh shortly.</Notice>
        ) : (
          <Panel className="overflow-x-auto">
            <table className="data-table min-w-[760px]">
              <thead><tr><th>Lender and product</th><th>Purposes</th><th className="text-right">Rate range</th><th className="text-right">Processing fee</th><th>Status</th></tr></thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td><p className="font-semibold">{p.partner}</p><p className="text-muted">{p.name}, {p.rate_type}</p></td>
                    <td className="text-muted">{p.purposes.map(purposeLabel).join(", ")}</td>
                    <td className="num text-right">{p.rate_min}% – {p.rate_max}%</td>
                    <td className="num text-right">{p.processing_fee_percent}%{p.processing_fee_max ? ` (max ${formatINR(p.processing_fee_max)})` : ""}<div className="text-xs text-muted">+ GST</div></td>
                    <td>
                      <Badge tone={p.data_status === "verified" ? "success" : "warn"}>{p.data_status}</Badge>
                      <p className="mt-1 text-xs text-muted">{p.verified_on ? `Checked ${p.verified_on}` : "No source"}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}
        <section className="prose-content">
          <h2>Charges to expect on any home loan</h2>
          {charges.body.map((b, i) => ("ul" in b ? <ul key={i}>{b.ul.map((x) => <li key={x}>{x}</li>)}</ul> : "p" in b ? <p key={i}>{b.p}</p> : null))}
          <p>See them added up for your loan in the <Link href="/compare-home-loans">comparison</Link>.</p>
        </section>
      </div>
    </Container>
  );
}
