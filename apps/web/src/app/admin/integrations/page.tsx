import { many, withTx } from "@loanapp/db";
import { Badge, Panel } from "@/components/ui";
import { registeredAdapters } from "@/server/lenders/registry";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "Integrations" };
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function IntegrationsPage() {
  const actor = await requireStaff(["super_admin", "operations_manager", "auditor"]);
  const health = await Promise.all(registeredAdapters().map(async (a) => ({ key: a.key, sandbox: a.isSandbox, ...(await a.healthCheck()) })));
  const [webhooks, notifications, failedSubs] = await withTx({ userId: actor.id }, async (tx) => [
    await many<{ provider: string; event_id: string; status: string; signature_valid: boolean; error: string | null; received_at: Date }>(tx, "select provider, event_id, status, signature_valid, error, received_at from integration_webhook_events order by received_at desc limit 30"),
    await many<{ template_key: string; channel: string; status: string; suppressed_reason: string | null; attempts: number; last_error: string | null; created_at: Date; provider: string }>(tx, "select template_key, channel, status, suppressed_reason, attempts, last_error, created_at, provider from notification_logs order by created_at desc limit 40"),
    await many<{ reference_no: string; last_error: string | null; attempts: number }>(tx, "select a.reference_no, s.last_error, s.attempts from lender_submissions s join applications a on a.id = s.application_id where s.status = 'failed'"),
  ] as const);
  return (
    <div className="space-y-8">
      <h1 className="text-3xl">Integrations</h1>
      <Panel className="overflow-hidden">
        <h2 className="border-b border-line px-5 py-3 text-lg">Lender adapters</h2>
        <table className="data-table"><thead><tr><th>Adapter</th><th>Health</th><th>Detail</th></tr></thead>
          <tbody>{health.map((h) => <tr key={h.key}><td>{h.key} {h.sandbox && <Badge tone="warn">sandbox</Badge>}</td><td><Badge tone={h.ok ? "success" : "danger"}>{h.ok ? "OK" : "Down"}</Badge></td><td className="text-muted">{h.detail}</td></tr>)}</tbody>
        </table>
      </Panel>
      {failedSubs.length > 0 && (
        <Panel className="overflow-hidden">
          <h2 className="border-b border-line px-5 py-3 text-lg">Failed lender submissions</h2>
          <table className="data-table"><tbody>{failedSubs.map((f) => <tr key={f.reference_no}><td className="num">{f.reference_no}</td><td className="text-red">{f.last_error}</td><td className="num">{f.attempts} attempts</td></tr>)}</tbody></table>
        </Panel>
      )}
      <Panel className="overflow-x-auto">
        <h2 className="border-b border-line px-5 py-3 text-lg">Webhook events</h2>
        <table className="data-table min-w-[700px]"><thead><tr><th>Received</th><th>Provider</th><th>Event</th><th>Signature</th><th>Status</th><th>Note</th></tr></thead>
          <tbody>{webhooks.length === 0 ? <tr><td colSpan={6} className="text-muted">No events yet.</td></tr> : webhooks.map((w) => (
            <tr key={w.provider + w.event_id}><td className="num whitespace-nowrap">{dt.format(w.received_at)}</td><td>{w.provider}</td><td className="font-mono text-xs">{w.event_id.slice(0, 28)}</td><td>{w.signature_valid ? "valid" : <span className="text-red">invalid</span>}</td><td>{w.status}</td><td className="text-xs text-muted">{w.error}</td></tr>
          ))}</tbody>
        </table>
      </Panel>
      <Panel className="overflow-x-auto">
        <h2 className="border-b border-line px-5 py-3 text-lg">Recent notifications</h2>
        <table className="data-table min-w-[700px]"><thead><tr><th>When</th><th>Template</th><th>Channel</th><th>Provider</th><th>Status</th><th>Detail</th></tr></thead>
          <tbody>{notifications.map((n, i) => (
            <tr key={i}><td className="num whitespace-nowrap">{dt.format(n.created_at)}</td><td>{n.template_key}</td><td>{n.channel}</td><td>{n.provider}</td>
              <td><Badge tone={n.status === "failed" ? "danger" : n.status === "suppressed" ? "neutral" : "success"}>{n.status}</Badge></td>
              <td className="text-xs text-muted">{n.suppressed_reason ?? n.last_error ?? ""}{n.attempts > 1 ? ` (${n.attempts} attempts)` : ""}</td></tr>
          ))}</tbody>
        </table>
      </Panel>
    </div>
  );
}
