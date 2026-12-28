import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatINR, formatTenure } from "@loanapp/finance";
import { withdrawAction } from "@/app/actions/apply";
import { DocumentList } from "@/components/documents/DocumentList";
import { StatusBadge, WHO_LABEL } from "@/components/account/StatusBadge";
import { Timeline } from "@/components/account/Timeline";
import { WithdrawForm } from "@/components/account/WithdrawForm";
import { Badge, Button, Notice, Panel, cn } from "@/components/ui";
import { CREDIT_SCORE_BANDS, employmentLabel, purposeLabel, STATUS_META, TERMINAL_STATUSES } from "@/lib/domain";
import { LOAN_USES } from "@/lib/validation";
import { AppError, checklistStatus, getOwnApplication } from "@/server/applications/service";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Application" };

const RESPONSIBLE = { customer: { label: "You", tone: "warn" }, platform: { label: "Our team", tone: "info" }, lender: { label: "Lender", tone: "neutral" } } as const;
const UPLOADABLE = ["submitted", "documents_pending", "documents_received", "verification_in_progress", "additional_info_requested", "submitted_to_lender", "lender_review"];

export default async function ApplicationDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { tab = "progress" } = await searchParams;
  const user = await requireUser(`/account/applications/${id}`);
  const full = await getOwnApplication(user, id).catch((e) => (e instanceof AppError ? null : Promise.reject(e)));
  if (!full) notFound();
  if (full.app.status === "draft") redirect(`/apply/${id}`);
  const { app } = full;
  const meta = STATUS_META[app.status];
  const open = full.tasks.filter((t) => t.status === "open");
  const items = checklistStatus(full);
  const tabs = [["progress", "Progress"], ["documents", "Documents"], ["details", "Details"]] as const;
  const canWithdraw = !TERMINAL_STATUSES.includes(app.status) && app.status !== "withdrawal_requested";

  return (
    <div className="space-y-6">
      <nav className="text-sm"><Link href="/account">Your applications</Link></nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl">{purposeLabel(app.loan_purpose)}</h1>
          <p className="mt-1 text-muted"><span className="num font-semibold text-ink">{app.reference_no}</span>{app.requested_amount ? `, ${formatINR(app.requested_amount)} over ${formatTenure(app.tenure_months ?? 0)}` : ""}</p>
        </div>
        <StatusBadge status={app.status} />
      </div>

      <Panel className="p-5">
        <p className="font-semibold">{meta.label}{meta.who !== "none" ? <span className="font-normal text-muted"> {WHO_LABEL[meta.who]}</span> : null}</p>
        <p className="mt-1 text-ink-soft">{meta.explain}</p>
        {["approved", "declined", "disbursed", "lender_review"].includes(app.status) && (
          <p className="mt-2 text-sm text-muted">This status was reported to us by the lender. Their written communication is the authoritative record.</p>
        )}
      </Panel>

      {open.length > 0 && (
        <section aria-labelledby="tasks">
          <h2 id="tasks" className="mb-3 text-xl">Open tasks</h2>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {open.map((t) => (
              <li key={t.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-semibold">{t.title}</p>
                  {t.detail && <p className="text-sm text-muted">{t.detail}</p>}
                </div>
                <Badge tone={RESPONSIBLE[t.responsible].tone}>{RESPONSIBLE[t.responsible].label}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div role="tablist" aria-label="Application sections" className="flex gap-1 border-b border-line">
        {tabs.map(([k, l]) => (
          <Link key={k} role="tab" aria-selected={tab === k} href={`?tab=${k}`} className={cn("-mb-px border-b-2 px-4 py-2 text-[15px] no-underline hover:no-underline", tab === k ? "border-blue font-semibold text-ink" : "border-transparent text-muted hover:text-ink")}>
            {l}
          </Link>
        ))}
      </div>

      {tab === "progress" && <Timeline status={app.status} history={full.history} />}

      {tab === "documents" && (
        <div className="space-y-4">
          {!UPLOADABLE.includes(app.status) && <Notice tone="info">This application is closed, so documents can no longer be added.</Notice>}
          <DocumentList applicationId={id} items={items} canUpload={UPLOADABLE.includes(app.status)} path={`/account/applications/${id}`} />
          <p className="text-sm text-muted">Every time anyone opens one of your documents it&apos;s logged. Support staff can&apos;t open documents.</p>
        </div>
      )}

      {tab === "details" && (
        <dl className="divide-y divide-line rounded-lg border border-line">
          {[
            ["Applicant", full.applicant ? `${full.applicant.full_name}, born ${full.applicant.date_of_birth}` : "—"],
            ["Location", full.applicant ? `${full.applicant.city}, ${full.applicant.state}` : "—"],
            ["Income", full.incomes.filter((i) => !i.co_applicant_id).map((i) => `${employmentLabel(i.employment_type)}, ${formatINR(i.monthly_net_income)} a month`).join("; ") || "—"],
            ["Existing EMIs", full.liabilities.length ? formatINR(full.liabilities.reduce((s, l) => s + l.monthly_emi, 0)) + " a month" : "None"],
            ["Credit history (as you told us)", CREDIT_SCORE_BANDS.find((b) => b.value === app.credit_score_band)?.label ?? "—"],
            ...(app.loan_purpose === "personal"
              ? [["Loan use", LOAN_USES.find(([v]) => v === app.loan_use)?.[1] ?? "—"]]
              : app.loan_purpose === "msme_business"
                ? [["Business", full.business ? `${full.business.business_name}, turnover ${formatINR(full.business.annual_turnover)}` : "—"]]
                : [["Property", full.property?.property_identified ? `${full.property.city ?? ""}${full.property.estimated_value ? `, ${formatINR(full.property.estimated_value)}` : ""}${full.property.land_area_acres ? `, ${full.property.land_area_acres} acres` : ""}` : "Not chosen yet"]]),
            ["Co-applicants", full.coApplicants.map((c) => `${c.full_name} (${c.relationship})`).join(", ") || "None"],
            ["Lender preference", full.product ? `${full.product.partner_name} — ${full.product.name}` : "Not chosen"],
          ].map(([k, v]) => (
            <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-[180px_1fr]"><dt className="text-sm text-muted">{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4 border-t border-line pt-6">
        <Button asChild variant="outline" size="sm"><Link href={`/account/support?application=${id}`}>Ask about this application</Link></Button>
        {canWithdraw && <WithdrawForm action={withdrawAction.bind(null, id)} isDraft={false} />}
      </div>
    </div>
  );
}
