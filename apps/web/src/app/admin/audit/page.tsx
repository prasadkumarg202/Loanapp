import { DateRange } from "@/components/admin/DateRange";
import { Button, Input, Panel } from "@/components/ui";
import { auditLog } from "@/server/admin/service";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "Audit log" };
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "Asia/Kolkata" });

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string; from?: string; to?: string }> }) {
  const actor = await requireStaff(["super_admin", "operations_manager", "auditor"]);
  const sp = await searchParams;
  const rows = await auditLog(actor, sp);
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl">Audit log</h1><p className="mt-2 text-muted">Append-only. The database rejects edits and deletions of these records.</p></div>
      <Panel className="p-4">
        <form method="get" className="flex flex-wrap items-end gap-4">
          <label className="text-sm"><span className="mb-1 block font-semibold">Action starts with</span><Input name="action" defaultValue={sp.action} placeholder="document., application.status" className="h-9 w-64" /></label>
          <DateRange from={sp.from} to={sp.to} />
          <Button type="submit" size="sm">Filter</Button>
        </form>
      </Panel>
      <Panel className="overflow-x-auto">
        <table className="data-table min-w-[900px]">
          <thead><tr><th>When</th><th>Action</th><th>Actor</th><th>Entity</th><th>Application</th><th>Details</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td className="num whitespace-nowrap">{dt.format(r.created_at)}</td>
              <td className="font-mono text-xs">{r.action}</td>
              <td>{r.actor ?? <span className="text-muted">system</span>}{r.actor_roles.length ? <span className="block text-xs text-muted">{r.actor_roles.join(", ")}</span> : null}</td>
              <td className="text-xs">{r.entity_type}</td>
              <td className="num">{r.reference_no ?? "—"}</td>
              <td className="max-w-xs truncate font-mono text-xs text-muted" title={JSON.stringify(r.metadata)}>{Object.keys(r.metadata).length ? JSON.stringify(r.metadata) : ""}</td>
            </tr>
          ))}</tbody>
        </table>
      </Panel>
    </div>
  );
}
