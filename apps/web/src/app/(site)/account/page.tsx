import Link from "next/link";
import { formatINRCompact } from "@loanapp/finance";
import { StatusBadge, WHO_LABEL } from "@/components/account/StatusBadge";
import { Button, EmptyState, Notice, Panel } from "@/components/ui";
import { purposeLabel, STATUS_META, TERMINAL_STATUSES } from "@/lib/domain";
import { stepByNumber } from "@/lib/wizard";
import { listOwnApplications } from "@/server/applications/service";
import { requireUser } from "@/server/auth/session";
import { listTickets } from "@/server/customer/service";

export const metadata = { title: "My applications" };

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default async function AccountHome({ searchParams }: { searchParams: Promise<{ withdrawn?: string }> }) {
  const user = await requireUser("/account");
  const { withdrawn } = await searchParams;
  const [apps, tickets] = await Promise.all([listOwnApplications(user), listTickets(user)]);
  const active = apps.filter((a) => !TERMINAL_STATUSES.includes(a.status));
  const closed = apps.filter((a) => TERMINAL_STATUSES.includes(a.status));
  const openTickets = tickets.filter((t) => !["resolved", "closed"].includes(t.status));
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl">Your applications</h1>
        <Button asChild><Link href="/apply">Start a new application</Link></Button>
      </div>
      {withdrawn && <Notice tone="success">Done. Drafts are deleted straight away; for submitted applications our team will confirm the withdrawal.</Notice>}

      {active.length === 0 ? (
        <EmptyState title="No active applications" body="Check how much you could borrow, then start an application when you're ready. It saves as you go." action={<Button asChild variant="outline"><Link href="/home-loan-eligibility-calculator">Check eligibility</Link></Button>} />
      ) : (
        <ul className="space-y-3">
          {active.map((a) => {
            const meta = STATUS_META[a.status];
            const href = a.status === "draft" ? `/apply/${a.id}/${stepByNumber(a.current_step).key}` : `/account/applications/${a.id}`;
            return (
              <li key={a.id}>
                <Panel className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={href} className="font-display text-lg font-semibold text-ink">{purposeLabel(a.loan_purpose)}</Link>
                      <StatusBadge status={a.status} />
                    </div>
                    <p className="mt-1 text-sm text-muted">
                      <span className="num">{a.reference_no}</span>
                      {a.requested_amount ? `, ${formatINRCompact(a.requested_amount)}` : ""}, updated {dateFmt.format(a.updated_at)}
                    </p>
                    <p className="mt-2 text-sm text-ink-soft">
                      {a.status === "draft" ? `Next: ${stepByNumber(a.current_step).label}` : meta.explain}
                      {meta.who !== "none" && a.status !== "draft" ? <span className="text-muted"> {WHO_LABEL[meta.who]}.</span> : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {a.customer_tasks > 0 && <span className="text-sm font-semibold text-amber">{a.customer_tasks} for you to do</span>}
                    <Button asChild variant={a.status === "draft" || a.customer_tasks ? "primary" : "outline"}>
                      <Link href={href}>{a.status === "draft" ? "Continue" : "View"}</Link>
                    </Button>
                  </div>
                </Panel>
              </li>
            );
          })}
        </ul>
      )}

      <section className="grid gap-6 md:grid-cols-2">
        <Panel className="p-5">
          <h2 className="text-lg">Support requests</h2>
          {openTickets.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Nothing open. <Link href="/account/support">Ask a question</Link></p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {openTickets.slice(0, 4).map((t) => <li key={t.id}><Link href={`/account/support/${t.id}`}>{t.subject}</Link> <span className="text-muted">({t.status.replace(/_/g, " ")})</span></li>)}
            </ul>
          )}
        </Panel>
        <Panel className="p-5">
          <h2 className="text-lg">Closed applications</h2>
          {closed.length === 0 ? <p className="mt-2 text-sm text-muted">None.</p> : (
            <ul className="mt-3 space-y-2 text-sm">
              {closed.map((a) => <li key={a.id}><Link href={`/account/applications/${a.id}`} className="num">{a.reference_no}</Link> <span className="text-muted">{purposeLabel(a.loan_purpose)}, {STATUS_META[a.status].label.toLowerCase()}</span></li>)}
            </ul>
          )}
        </Panel>
      </section>
    </div>
  );
}
