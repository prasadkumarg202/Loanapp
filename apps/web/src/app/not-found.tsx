import Link from "next/link";
import { Button, Container } from "@/components/ui";

export default function NotFound() {
  return (
    <Container className="py-24 text-center">
      <p className="num font-display text-6xl font-bold text-line-strong">404</p>
      <h1 className="mt-4 text-3xl">This page doesn&apos;t exist</h1>
      <p className="mt-2 text-muted">The link may be old, or the item may belong to another account.</p>
      <Button asChild className="mt-6"><Link href="/">Go to the home page</Link></Button>
    </Container>
  );
}
