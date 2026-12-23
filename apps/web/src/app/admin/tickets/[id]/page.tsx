import Link from "next/link";
import { notFound } from "next/navigation";
import { ticketReplyStaffAction } from "@/app/actions/admin";
import { ActionForm } from "@/components/admin/ActionForm";
import { Panel, Select, Textarea } from "@/components/ui";
import { can } from "@/server/auth/permissions";
import { requireStaff } from "@/server/auth/session";
import { getTicket } from "@/server/customer/service";

export const metadata = { title: "Ticket" };
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function StaffTicket({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireStaff(["super_admin", "operations_manager", "support_agent", "auditor"]);
  const t = await getTicket(actor, id);
  if (!t) notFound();
  return (
    <div className="max-w-3xl space-y-6">
      <nav className="text-sm"><Link href="/admin/tickets">Support tickets</Link></nav>
      <div>
        <h1 className="text-2xl">{t.subject}</h1>
        <p className="num text-sm text-muted">{t.ticket_no}, {t.category}, {t.status.replace(/_/g, " ")}{t.reference_no ? `, about ${t.reference_no}` : ""}</p>
      </div>
      <ol className="space-y-3">
        {t.messages.map((m) => (
          <li key={m.id} className={`rounded-lg border p-4 ${m.internal ? "border-amber/40 bg-amber-tint" : m.author_kind === "staff" ? "border-blue/25 bg-sky" : "border-line bg-paper"}`}>
            <p className="text-xs text-muted">{m.internal ? "Internal note, " : ""}{m.author ?? (m.author_kind === "staff" ? "Staff" : "Customer")}, {dt.format(m.created_at)}</p>
            <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
          </li>
        ))}
      </ol>
      {can(actor.roles, "tickets.manage") && (
        <Panel className="p-5">
          <ActionForm action={ticketReplyStaffAction.bind(null, id)} submitLabel="Save">
            <Textarea name="body" placeholder="Reply to the customer, or an internal note" />
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="internal" className="h-4 w-4 accent-blue" />Internal note (not shown to customer)</label>
              <label className="flex items-center gap-2 text-sm">Status
                <Select name="status" defaultValue={t.status === "open" ? "in_progress" : t.status} className="h-8 w-48 text-sm">
                  {["open", "in_progress", "waiting_on_customer", "resolved", "closed"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
                </Select>
              </label>
            </div>
          </ActionForm>
        </Panel>
      )}
    </div>
  );
}
