import { redirect } from "next/navigation";
import { Container, Notice, Panel } from "@/components/ui";
import { googleEnabled } from "@/server/auth/google";
import { currentUser } from "@/server/auth/session";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in", robots: { index: false } };

const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled. Try again, or use your mobile number.",
  off: "Google sign-in isn't available yet. Please use your mobile number.",
  email_unverified: "That Google account's email isn't verified. Use another account or your mobile number.",
  unavailable: "Google sign-in isn't available right now. Please try again later or use your mobile number.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; google?: string; addPhone?: string }> }) {
  const { next, google, addPhone } = await searchParams;
  const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/account";
  const user = await currentUser();
  const linking = !!user && !user.phone && addPhone === "1";
  if (user && !linking) redirect(dest);
  return (
    <Container className="flex justify-center py-16">
      <Panel className="w-full max-w-md p-8">
        <h1 className="text-3xl">{linking ? "Add your mobile number" : "Sign in"}</h1>
        <p className="mt-2 mb-8 text-muted">
          {linking
            ? "Lenders need a verified mobile number for your application. We'll text you a code to confirm it."
            : "Use your mobile number or your Google account. New here? The same steps create your account."}
        </p>
        {google && <Notice tone="danger" className="mb-6">{GOOGLE_ERRORS[google] ?? "Google sign-in didn't work. Please try again, or use your mobile number."}</Notice>}
        <LoginForm next={dest} googleEnabled={googleEnabled() && !linking} linking={linking} />
      </Panel>
    </Container>
  );
}
