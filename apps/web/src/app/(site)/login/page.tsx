import { redirect } from "next/navigation";
import { Container, Panel } from "@/components/ui";
import { currentUser } from "@/server/auth/session";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/account";
  if (await currentUser()) redirect(dest);
  return (
    <Container className="flex justify-center py-16">
      <Panel className="w-full max-w-md p-8">
        <h1 className="text-3xl">Sign in</h1>
        <p className="mt-2 mb-8 text-muted">Use your mobile number. New here? The same steps create your account.</p>
        <LoginForm next={dest} />
      </Panel>
    </Container>
  );
}
