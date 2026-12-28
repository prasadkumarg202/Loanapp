import Link from "next/link";
import { Button, Container, PageHeader } from "@/components/ui";
import { LOAN_PURPOSES, PURPOSE_GROUPS } from "@/lib/domain";
import { seoMetadata } from "@/server/seo/metadata";

export function generateMetadata() {
  return seoMetadata("/loans");
}

export default function LoansHub() {
  return (
    <Container className="py-12">
      <PageHeader title="Loans" lead="Choose what you're borrowing for. Every loan uses the same guided application and the same transparent comparison." />
      <div className="mt-10 grid gap-12 lg:grid-cols-3">
        {PURPOSE_GROUPS.map((g) => (
          <section key={g.key} aria-labelledby={`g-${g.key}`}>
            <h2 id={`g-${g.key}`} className="border-b-2 border-ink pb-2 text-xl">{g.label}</h2>
            <ul className="divide-y divide-line">
              {LOAN_PURPOSES.filter((p) => p.group === g.key).map((p) => (
                <li key={p.value} className="py-4">
                  <Link href={p.href} className="font-display text-lg font-semibold text-ink">{p.label}</Link>
                  <p className="text-sm text-muted">{p.short}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section className="mt-14 flex flex-col gap-4 rounded-lg border border-line bg-canvas p-6 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-xl">Low credit score or no credit history?</h2>
          <p className="mt-1 max-w-2xl text-ink-soft">You can still apply. See which options are realistic and how to fix mistakes in your credit report.</p>
        </div>
        <Button asChild variant="outline"><Link href="/low-credit-score-loans">Options with a low score</Link></Button>
      </section>
    </Container>
  );
}
