import Link from "next/link";
import { NewTicketForm } from "@/components/account/TicketForms";
import { Badge, Panel } from "@/components/ui";
import { brand } from "@/lib/brand";
import { listOwnApplications } from "@/server/applications/service";
import { requireUser } from "@/server/auth/session";
import { listTickets } from "@/server/customer/service";

export const metadata = { title: "Support" };
const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ application?: string }> }) {
  const user = await requireUser("/account/support");
  const { application } = await searchParams;
  const [tickets, apps] = await Promise.all([listTickets(user), listOwnApplications(user)]);
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl">Support</h1>
        <p className="mt-2 text-muted">Ask a question or raise a complaint. You&apos;ll get a ticket number and can follow replies here. You can also email {brand.supportEmail}.</p>
      </div>
      {tickets.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {tickets.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div><Link href={`/account/support/${t.id}`} className="font-semibold">{t.subject}</Link><p className="num text-xs text-muted">{t.ticket_no}, updated {dateFmt.format(t.updated_at)}</p></div>
              <Badge tone={["resolved", "closed"].includes(t.status) ? "success" : t.status === "waiting_on_customer" ? "warn" : "info"}>{t.status.replace(/_/g, " ")}</Badge>
            </li>
          ))}
        </ul>
      )}
      <Panel className="p-5">
        <h2 className="mb-4 text-xl">New request</h2>
        <NewTicketForm applications={apps.map((a) => ({ id: a.id, label: a.reference_no }))} defaultApplication={application} />
      </Panel>
    </div>
  );
}
