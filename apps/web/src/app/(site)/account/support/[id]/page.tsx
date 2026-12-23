import Link from "next/link";
import { notFound } from "next/navigation";
import { ticketReplyAction } from "@/app/actions/account";
import { ReplyForm } from "@/components/account/TicketForms";
import { Badge, Notice } from "@/components/ui";
import { requireUser } from "@/server/auth/session";
import { getTicket } from "@/server/customer/service";

export const metadata = { title: "Support request" };
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function TicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const { created } = await searchParams;
  const user = await requireUser(`/account/support/${id}`);
  const t = await getTicket(user, id);
  if (!t || t.user_id !== user.id) notFound();
  return (
    <div className="space-y-6">
      <nav className="text-sm"><Link href="/account/support">Support</Link></nav>
      {created && <Notice tone="success">Request received. Your ticket number is <strong className="num">{t.ticket_no}</strong>.</Notice>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl">{t.subject}</h1>
          <p className="num text-sm text-muted">{t.ticket_no}{t.reference_no ? `, about ${t.reference_no}` : ""}</p>
        </div>
        <Badge tone="info">{t.status.replace(/_/g, " ")}</Badge>
      </div>
      <ol className="space-y-3">
        {t.messages.filter((m) => !m.internal).map((m) => (
          <li key={m.id} className={`rounded-lg border p-4 ${m.author_kind === "staff" ? "border-blue/25 bg-sky" : "border-line"}`}>
            <p className="text-xs text-muted">{m.author_kind === "staff" ? "Support team" : "You"}, {dt.format(m.created_at)}</p>
            <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
          </li>
        ))}
      </ol>
      {t.status !== "closed" && <ReplyForm action={ticketReplyAction.bind(null, id)} />}
    </div>
  );
}
