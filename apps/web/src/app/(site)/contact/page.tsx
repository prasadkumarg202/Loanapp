import Link from "next/link";
import { NewTicketForm } from "@/components/account/TicketForms";
import { Button, Container, PageHeader, Panel } from "@/components/ui";
import { brand, whatsappLink } from "@/lib/brand";
import { listOwnApplications } from "@/server/applications/service";
import { currentUser } from "@/server/auth/session";
import { seoMetadata } from "@/server/seo/metadata";

export function generateMetadata() {
  return seoMetadata("/contact");
}

export default async function ContactPage() {
  const user = await currentUser();
  const apps = user ? await listOwnApplications(user) : [];
  return (
    <Container className="py-12">
      <PageHeader title="Contact and support" lead="Questions about an application, a document or how something works — we'll reply in your account and by SMS." />
      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_320px]">
        <Panel className="p-6">
          {user ? (
            <>
              <h2 className="mb-4 text-xl">Send us a request</h2>
              <NewTicketForm applications={apps.map((a) => ({ id: a.id, label: a.reference_no }))} />
            </>
          ) : (
            <>
              <h2 className="text-xl">Sign in to raise a request</h2>
              <p className="mt-2 text-ink-soft">Signing in lets us link your request to your application and reply securely. It only takes your mobile number.</p>
              <Button asChild className="mt-5"><Link href="/login?next=/account/support">Sign in</Link></Button>
            </>
          )}
        </Panel>
        <aside className="space-y-6 text-sm">
          <div className="border-t-2 border-ink pt-4">
            <p className="font-display font-semibold">Email</p>
            <p><a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a></p>
            {brand.supportPhone && <><p className="mt-3 font-display font-semibold">Phone and WhatsApp</p><p className="num"><a href={`tel:+91${brand.supportPhone.replace(/\D/g, "").slice(-10)}`}>{brand.supportPhone}</a>{" · "}<a href={whatsappLink("Hi, I'm interested in a loan.") ?? "#"} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a></p></>}
          </div>
          <div className="border-t-2 border-ink pt-4">
            <p className="font-display font-semibold">Complaints</p>
            <p className="text-ink-soft">See <Link href="/grievance-redressal">grievance redressal</Link> for timelines and escalation.</p>
          </div>
          <div className="border-t-2 border-ink pt-4 text-ink-soft">We will never ask for your OTP, passwords or card PIN — by phone, SMS, email or WhatsApp.</div>
        </aside>
      </div>
    </Container>
  );
}
