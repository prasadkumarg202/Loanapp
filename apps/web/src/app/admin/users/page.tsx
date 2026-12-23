import { completeDeletionAction, grantRoleAction, revokeRoleAction } from "@/app/actions/admin";
import { ActionForm } from "@/components/admin/ActionForm";
import { Badge, Button, Input, Panel, Select } from "@/components/ui";
import { ROLE_LABELS, STAFF_ROLES, type StaffRole } from "@/lib/domain";
import { listDataRequests, staffList } from "@/server/admin/service";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "Staff and privacy" };
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default async function UsersPage() {
  const actor = await requireStaff(["super_admin"]);
  const [staff, requests] = await Promise.all([staffList(actor), listDataRequests(actor)]);
  return (
    <div className="space-y-8">
      <h1 className="text-3xl">Staff and privacy requests</h1>
      <Panel className="p-5">
        <h2 className="mb-3 text-lg">Grant a role</h2>
        <p className="mb-3 text-sm text-muted">The person must have signed in once with their mobile number. Give the least access the job needs.</p>
        <ActionForm action={grantRoleAction} submitLabel="Grant role" className="flex flex-wrap items-end gap-3 space-y-0">
          <label className="text-sm"><span className="mb-1 block">Mobile number</span><Input name="phone" inputMode="tel" className="h-9 w-48" required /></label>
          <label className="text-sm"><span className="mb-1 block">Role</span><Select name="role" className="h-9 w-64">{STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select></label>
        </ActionForm>
      </Panel>
      <Panel className="overflow-x-auto">
        <table className="data-table min-w-[640px]">
          <thead><tr><th>Name</th><th>Mobile</th><th>Roles</th></tr></thead>
          <tbody>{staff.map((s) => (
            <tr key={s.id}>
              <td>{s.full_name ?? "—"}</td>
              <td className="num">{s.phone}</td>
              <td className="flex flex-wrap gap-2">{s.roles.map((r) => (
                <form key={r} action={revokeRoleAction.bind(null, s.id, r)} className="inline-flex items-center gap-1">
                  <Badge>{ROLE_LABELS[r as StaffRole] ?? r}</Badge>
                  <Button type="submit" variant="link" size="sm" className="h-auto text-xs text-red" aria-label={`Remove ${r}`}>remove</Button>
                </form>
              ))}</td>
            </tr>
          ))}</tbody>
        </table>
      </Panel>
      <section className="space-y-3">
        <h2 className="text-2xl">Privacy requests</h2>
        <Panel className="overflow-x-auto">
          <table className="data-table min-w-[600px]">
            <thead><tr><th>Received</th><th>Mobile</th><th>Request</th><th>Status</th><th></th></tr></thead>
            <tbody>{requests.length === 0 ? <tr><td colSpan={5} className="text-muted">No requests.</td></tr> : requests.map((r) => (
              <tr key={r.id}>
                <td className="num">{dt.format(r.created_at)}</td><td className="num">{r.phone}</td><td>{r.kind.replace(/_/g, " ")}</td><td>{r.status}</td>
                <td>{r.kind === "account_deletion" && ["open", "in_progress"].includes(r.status) && (
                  <form action={completeDeletionAction.bind(null, r.id)}><Button type="submit" size="sm" variant="danger">Complete deletion</Button></form>
                )}</td>
              </tr>
            ))}</tbody>
          </table>
        </Panel>
      </section>
    </div>
  );
}
