import Link from "next/link";
import { Badge, EmptyState, Panel } from "@/components/ui";
import { listTickets } from "@/server/admin/service";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "Support tickets" };
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const STATUSES = ["open", "in_progress", "waiting_on_customer", "resolved", "closed"];

export default async function Tickets({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const actor = await requireStaff(["super_admin", "operations_manager", "support_agent", "auditor"]);
  const { status } = await searchParams;
  const rows = await listTickets(actor, STATUSES.includes(status ?? "") ? status : undefined);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Support tickets</h1>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/admin/tickets" className={!status ? "font-semibold" : ""}>All</Link>
        {STATUSES.map((s) => <Link key={s} href={`?status=${s}`} className={status === s ? "font-semibold" : ""}>{s.replace(/_/g, " ")}</Link>)}
      </div>
      {rows.length === 0 ? <EmptyState title="No tickets" /> : (
        <Panel className="overflow-x-auto">
          <table className="data-table min-w-[760px]">
            <thead><tr><th>Ticket</th><th>Subject</th><th>Customer</th><th>Category</th><th>Status</th><th>Updated</th></tr></thead>
            <tbody>{rows.map((t) => (
              <tr key={t.id}>
                <td><Link href={`/admin/tickets/${t.id}`} className="num font-semibold">{t.ticket_no}</Link></td>
                <td>{t.subject}{t.reference_no ? <span className="num block text-xs text-muted">{t.reference_no}</span> : null}</td>
                <td>{t.customer ?? "—"}</td>
                <td>{t.category}{t.priority === "high" ? <Badge tone="danger" className="ml-1">high</Badge> : null}</td>
                <td>{t.status.replace(/_/g, " ")}</td>
                <td className="num whitespace-nowrap">{dt.format(t.updated_at)}</td>
              </tr>
            ))}</tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
