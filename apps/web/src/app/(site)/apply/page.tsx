import { Container, PageHeader } from "@/components/ui";
import { requireUserWithPhone } from "@/server/auth/session";
import { StartForm } from "./StartForm";

export const metadata = { title: "Start your application", robots: { index: false } };

export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ purpose?: string; product?: string }> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  await requireUserWithPhone(`/apply${qs ? `?${qs}` : ""}`);
  return (
    <Container className="max-w-3xl py-12">
      <PageHeader title="Start your application" lead="Home, land, personal or business — the same guided steps. If you&apos;ve started one for the same purpose, we&apos;ll take you back to it." />
      <div className="mt-8"><StartForm purpose={sp.purpose} product={sp.product} /></div>
    </Container>
  );
}
