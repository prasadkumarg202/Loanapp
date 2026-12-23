import Link from "next/link";
import { Container, PageHeader } from "@/components/ui";
import { GUIDES } from "@/content/guides";
import { PAGES } from "@/content/pages";

export const metadata = { title: "Home loan guides", description: "Plain-language guides to home loan terms, rates, credit scores, fees, prepayment and buying your first home." };

export default function GuidesIndex() {
  const extra = ["first-time-homebuyer-guide", "salaried-applicants", "self-employed-applicants", "nri-applicants"].map((s) => PAGES[s]!);
  return (
    <Container className="py-12">
      <PageHeader title="Guides" lead="Short, plain-language explanations of how home loans work in India." />
      <ul className="mt-8 grid gap-x-10 md:grid-cols-2">
        {[...GUIDES.map((g) => ({ ...g, href: `/guides/${g.slug}` })), ...extra.map((p) => ({ ...p, href: `/${p.slug}` }))].map((g) => (
          <li key={g.href} className="border-b border-line py-5">
            <Link href={g.href} className="font-display text-lg font-semibold text-ink">{g.title}</Link>
            <p className="mt-1 text-sm text-muted">{g.summary}</p>
          </li>
        ))}
      </ul>
    </Container>
  );
}
