import Link from "next/link";
import { formatINRCompact } from "@loanapp/finance";
import { DateRange } from "@/components/admin/DateRange";
import { StatusBadge } from "@/components/account/StatusBadge";
import { Button, EmptyState, Input, Panel, Select } from "@/components/ui";
import { APPLICATION_STATUSES, LOAN_PURPOSES, purposeLabel, STATUS_META } from "@/lib/domain";
import { listCatalogue, searchApplications } from "@/server/admin/service";
import { can } from "@/server/auth/permissions";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "Applications" };
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export default async function Queue({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireStaff(["super_admin", "operations_manager", "loan_officer", "document_reviewer", "support_agent", "auditor"]);
  const sp = await searchParams;
  const filters = { q: sp.q, status: sp.status, from: sp.from, to: sp.to, partnerId: sp.partner, mine: sp.mine === "1", purpose: sp.purpose, lowScore: sp.lowScore === "1" };
  const rows = await searchApplications(actor, filters);
  const partners = can(actor.roles, "lenders.view") ? (await listCatalogue(actor)).partners : [];
  const exportQs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => !!e[1])).toString();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl">Applications</h1>
        {can(actor.roles, "reports.export") && <Button asChild variant="outline" size="sm"><a href={`/api/admin/export?${exportQs}`}>Export CSV (minimised)</a></Button>}
      </div>
      <Panel className="p-4">
        <form className="grid gap-4 lg:grid-cols-[1fr_auto]" method="get">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-sm"><span className="mb-1 block font-semibold">Search</span><Input name="q" defaultValue={sp.q} placeholder="Reference, name or last 4 of mobile" className="h-9" /></label>
            <label className="text-sm"><span className="mb-1 block font-semibold">Stage</span>
              <Select name="status" defaultValue={sp.status ?? ""} className="h-9"><option value="">All stages</option>{APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}</Select>
            </label>
            <label className="text-sm"><span className="mb-1 block font-semibold">Loan type</span>
              <Select name="purpose" defaultValue={sp.purpose ?? ""} className="h-9"><option value="">All loan types</option>{LOAN_PURPOSES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>
            </label>
            {partners.length > 0 && (
              <label className="text-sm"><span className="mb-1 block font-semibold">Partner</span>
                <Select name="partner" defaultValue={sp.partner ?? ""} className="h-9"><option value="">All partners</option>{partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
              </label>
            )}
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="mine" value="1" defaultChecked={sp.mine === "1"} className="h-4 w-4 accent-blue" />Assigned to me</label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="lowScore" value="1" defaultChecked={sp.lowScore === "1"} className="h-4 w-4 accent-blue" />Low or no credit score</label>
            <div className="sm:col-span-2 xl:col-span-4"><DateRange from={sp.from} to={sp.to} /></div>
          </div>
          <div className="flex items-end gap-2"><Button type="submit" size="sm">Apply filters</Button><Button asChild variant="ghost" size="sm"><Link href="/admin/applications">Clear</Link></Button></div>
        </form>
      </Panel>
      {rows.length === 0 ? <EmptyState title="No applications match" body="Try a wider date range or clear the filters." /> : (
        <Panel className="overflow-x-auto">
          <table className="data-table min-w-[900px]">
            <thead><tr><th>Reference</th><th>Applicant</th><th>Purpose</th><th className="text-right">Amount</th><th>Stage</th><th>Owner</th><th className="text-right">Open tasks</th><th>Submitted</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/admin/applications/${r.id}`} className="num font-semibold">{r.reference_no}</Link></td>
                  <td>{r.full_name ?? <span className="text-muted">Not yet entered</span>}</td>
                  <td>{purposeLabel(r.loan_purpose)}</td>
                  <td className="num text-right">{r.requested_amount ? formatINRCompact(r.requested_amount) : "—"}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td>{r.assignee ?? <span className="text-muted">Unassigned</span>}</td>
                  <td className="num text-right">{r.open_tasks}</td>
                  <td className="num whitespace-nowrap">{r.submitted_at ? dt.format(r.submitted_at) : <span className="text-muted">Draft</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      <p className="text-xs text-muted">Showing up to 50 most recent. What you can see depends on your role and assignments.</p>
    </div>
  );
}
