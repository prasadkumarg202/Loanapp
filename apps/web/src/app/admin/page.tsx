import Link from "next/link";
import { DailyChart, StageChart } from "@/components/admin/Charts";
import { Notice, Panel, Stat } from "@/components/ui";
import { APPLICATION_STATUSES, STATUS_META } from "@/lib/domain";
import { dashboardMetrics, userActivity } from "@/server/admin/service";
import { can } from "@/server/auth/permissions";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "Dashboard" };

export default async function AdminHome() {
  const actor = await requireStaff();
  const m = await dashboardMetrics(actor);
  const u = can(actor.roles, "users.stats") ? await userActivity(actor) : null;
  const stage = APPLICATION_STATUSES.map((s) => ({ label: STATUS_META[s].label, n: m.byStage.find((b) => b.status === s)?.n ?? 0 })).filter((x) => x.n > 0);
  const f = m.funnel;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl">Dashboard</h1>
        {can(actor.roles, "applications.view") && <Link href="/admin/applications?mine=1">My assigned applications</Link>}
      </div>
      {!can(actor.roles, "applications.view") && <Notice tone="info">Application figures are hidden for your role.</Notice>}

      {u && (
        <section aria-labelledby="users-heading" className="space-y-3">
          <h2 id="users-heading" className="text-xl">Website users</h2>
          <Panel className="grid gap-6 p-5 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Registered users" value={u.total} sub={`${u.mobile} with mobile · ${u.google} with Google`} />
            <Stat label="Signed in now" value={u.online} sub="Active in the last 15 minutes" />
            <Stat label="Signed in today" value={u.today} sub={`${u.week} in the last 7 days`} />
            <Stat label="New users, last 7 days" value={u.new7} sub={`${u.new30} in 30 days`} />
          </Panel>
          <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            <Panel className="p-5">
              <h3 className="mb-4 text-lg">Sign-ins per day, last 14 days</h3>
              <DailyChart data={u.daily} />
            </Panel>
            <Panel className="p-5">
              <h3 className="mb-4 text-lg">Sign-ins, last 30 days</h3>
              <dl className="num grid grid-cols-2 gap-y-3 text-sm">
                <dt className="text-muted">Mobile (SMS code)</dt><dd className="text-right font-semibold">{u.signInsMobile}</dd>
                <dt className="text-muted">Google</dt><dd className="text-right font-semibold">{u.signInsGoogle}</dd>
                <dt className="border-t border-line pt-3 text-muted">Total</dt><dd className="border-t border-line pt-3 text-right font-semibold">{u.signInsMobile + u.signInsGoogle}</dd>
              </dl>
            </Panel>
          </div>
        </section>
      )}

      <Panel className="grid gap-6 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Submitted, last 7 days" value={m.newApps.d7} sub={`${m.newApps.d30} in 30 days`} />
        <Stat label="Waiting on customer documents" value={m.pendingDocs} sub="Open customer tasks" />
        <Stat label="Median time to lender" value={m.medianHoursToLender === null ? "—" : `${m.medianHoursToLender} h`} sub="Submitted → sent to lender" />
        <Stat label="Support backlog" value={m.supportBacklog.open} sub={`${m.supportBacklog.waiting} waiting on customer`} />
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel className="p-5">
          <h2 className="mb-4 text-lg">Applications by stage</h2>
          {stage.length ? <StageChart data={stage} /> : <p className="text-sm text-muted">No applications yet.</p>}
        </Panel>
        <Panel className="p-5">
          <h2 className="mb-4 text-lg">Submissions, last 14 days</h2>
          <DailyChart data={m.daily} />
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Panel className="overflow-hidden">
          <h2 className="border-b border-line px-5 py-3 text-lg">Conversion funnel</h2>
          <table className="data-table">
            <thead><tr><th>Stage</th><th className="text-right">Applications</th><th className="text-right">From previous</th></tr></thead>
            <tbody className="num">
              <tr><td>Started</td><td className="text-right">{f.drafts}</td><td className="text-right">—</td></tr>
              <tr><td>Submitted</td><td className="text-right">{f.submitted}</td><td className="text-right">{pct(f.submitted, f.drafts)}</td></tr>
              <tr><td>Documents complete</td><td className="text-right">{f.docs_complete}</td><td className="text-right">{pct(f.docs_complete, f.submitted)}</td></tr>
              <tr><td>Sent to lender</td><td className="text-right">{f.sent}</td><td className="text-right">{pct(f.sent, f.docs_complete)}</td></tr>
              <tr><td>Approved by lender</td><td className="text-right">{f.approved}</td><td className="text-right">{pct(f.approved, f.sent)}</td></tr>
            </tbody>
          </table>
        </Panel>
        <Panel className="overflow-hidden">
          <h2 className="border-b border-line px-5 py-3 text-lg">By lender partner</h2>
          <table className="data-table">
            <thead><tr><th>Partner</th><th className="text-right">Sent</th><th className="text-right">Accepted</th></tr></thead>
            <tbody className="num">{m.byPartner.map((p) => <tr key={p.partner}><td>{p.partner}</td><td className="text-right">{p.submissions}</td><td className="text-right">{p.accepted}</td></tr>)}</tbody>
          </table>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="p-5"><Stat label="Failed notifications" value={m.failedNotifications} sub={<Link href="/admin/integrations">Review</Link>} /></Panel>
        <Panel className="p-5"><Stat label="Integration errors (7 days)" value={m.integrationErrors} sub={<Link href="/admin/integrations">Review</Link>} /></Panel>
        <Panel className="overflow-hidden">
          <h2 className="border-b border-line px-5 py-3 text-base">Referral codes, 90 days</h2>
          {m.referrals.length === 0 ? <p className="px-5 py-3 text-sm text-muted">No referral traffic yet.</p> : (
            <table className="data-table"><thead><tr><th>Code</th><th className="text-right">Visits</th><th className="text-right">Applications</th></tr></thead>
              <tbody className="num">{m.referrals.map((r) => <tr key={r.code}><td>{r.code}</td><td className="text-right">{r.visits}</td><td className="text-right">{r.applications}</td></tr>)}</tbody></table>
          )}
        </Panel>
      </div>
    </div>
  );
}
