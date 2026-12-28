import Link from "next/link";
import { notFound } from "next/navigation";
import { formatINR, formatTenure } from "@loanapp/finance";
import {
  assignAction,
  noteAction,
  requestInfoAction,
  reviewDocAction,
  simulateAction,
  statusAction,
  submitToLenderAction,
} from "@/app/actions/admin";
import { ActionForm } from "@/components/admin/ActionForm";
import { ViewDocButton } from "@/components/admin/ViewDocButton";
import { StatusBadge } from "@/components/account/StatusBadge";
import { Timeline } from "@/components/account/Timeline";
import { Badge, Input, Notice, Panel, Select, Textarea } from "@/components/ui";
import { DOC_TYPES } from "@/lib/documents";
import { CREDIT_CONCERNS, CREDIT_SCORE_BANDS, employmentLabel, lowScoreProfile, purposeLabel, STATUS_META } from "@/lib/domain";
import { LOAN_USES } from "@/lib/validation";
import { getStaffApplication, staffList } from "@/server/admin/service";
import { checklistStatus, missingSections } from "@/server/applications/service";
import { staffNextStatuses } from "@/server/applications/state";
import { can } from "@/server/auth/permissions";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "Application" };
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function StaffApplication({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireStaff(["super_admin", "operations_manager", "loan_officer", "document_reviewer", "support_agent", "auditor"]);
  const a = await getStaffApplication(actor, id);
  if (!a) notFound();
  const app = a.app;
  const r = actor.roles;
  const canEdit = can(r, "applications.edit");
  const canDocs = can(r, "documents.view");
  const checklist = checklistStatus(a);
  const missing = missingSections(a);
  const staff = can(r, "applications.assign") ? await staffList(actor) : [];
  const nexts = staffNextStatuses(app.status);
  const sandboxSub = a.submissions.find((s) => s.status === "accepted");
  const totalEmi = a.liabilities.reduce((s, l) => s + l.monthly_emi, 0);
  const income = a.incomes.reduce((s, i) => s + i.monthly_net_income + i.other_monthly_income, 0) + a.coApplicants.reduce((s, c) => s + c.monthly_net_income, 0);

  return (
    <div className="space-y-6">
      <nav className="text-sm"><Link href="/admin/applications">Applications</Link></nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="num text-3xl">{app.reference_no}</h1>
          <p className="mt-1 text-muted">{a.applicant?.full_name ?? "Applicant details not yet entered"}, {purposeLabel(app.loan_purpose)}{app.requested_amount ? `, ${formatINR(app.requested_amount)} over ${formatTenure(app.tenure_months ?? 0)}` : ""}</p>
        </div>
        <div className="flex items-center gap-2"><StatusBadge status={app.status} /><Badge>{a.assignment ? `Owner: ${a.assignment.name}` : "Unassigned"}</Badge></div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <Panel className="overflow-hidden">
            <h2 className="border-b border-line px-5 py-3 text-lg">Completeness</h2>
            <div className="space-y-3 p-5">
              {missing.length ? <Notice tone="warn" title="Sections not complete">{missing.join(", ")}</Notice> : <Notice tone="success">All sections complete.</Notice>}
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Employment</dt><dd>{a.incomes.filter((i) => !i.co_applicant_id).map((i) => `${employmentLabel(i.employment_type)}, ${i.employer_or_business}, ${i.years_in_current_work} yrs`).join("") || "—"}</dd></div>
                <div><dt className="text-muted">Household income incl. co-applicants</dt><dd className="num">{formatINR(income)} / month</dd></div>
                <div><dt className="text-muted">Existing EMIs</dt><dd className="num">{formatINR(totalEmi)} / month ({income ? Math.round((totalEmi / income) * 100) : 0}% of income)</dd></div>
                <div className="sm:col-span-2"><dt className="text-muted">Credit history (self-declared, not a bureau check)</dt><dd className="flex flex-wrap items-center gap-2">
                  {CREDIT_SCORE_BANDS.find((b) => b.value === app.credit_score_band)?.label ?? "Not answered"}
                  {lowScoreProfile(app.credit_score_band, app.credit_concerns) && <Badge tone="warn">Route to lenders that consider low scores</Badge>}
                  {(app.credit_concerns ?? []).map((c) => <Badge key={c}>{CREDIT_CONCERNS.find((x) => x.value === c)?.label ?? c}</Badge>)}
                </dd></div>
                {app.loan_use && <div><dt className="text-muted">Loan use</dt><dd>{LOAN_USES.find(([v]) => v === app.loan_use)?.[1] ?? app.loan_use}</dd></div>}
                {a.business && (
                  <div className="sm:col-span-2"><dt className="text-muted">Business</dt><dd className="num">
                    {a.business.business_name}, {a.business.constitution.replace(/_/g, " ")}, {a.business.industry.replace(/_/g, " ")}, {a.business.years_in_business} yrs. Turnover {formatINR(a.business.annual_turnover)}{a.business.annual_net_profit != null ? `, profit ${formatINR(a.business.annual_net_profit)}` : ""}. Udyam {a.business.udyam_registered ? "yes" : "no"}, GST {a.business.gst_registered ? "yes" : "no"}, security {a.business.collateral_available ? "available" : "not offered"}.
                  </dd></div>
                )}
                {a.property?.land_area_acres != null && <div><dt className="text-muted">Land area</dt><dd className="num">{a.property.land_area_acres} acres{a.property.applicant_is_agriculturist === false ? ". Not an agriculturist: check state rules" : a.property.applicant_is_agriculturist ? ". Declared agriculturist" : ""}</dd></div>}
                <div><dt className="text-muted">Property</dt><dd>{a.property?.property_identified ? `${a.property.property_type ?? ""}, ${a.property.city ?? ""}${a.property.estimated_value ? `, ${formatINR(a.property.estimated_value)}` : ""}` : "Not identified"}</dd></div>
                <div><dt className="text-muted">Down payment</dt><dd className="num">{a.property ? formatINR(a.property.down_payment) : "—"}</dd></div>
                <div><dt className="text-muted">Lender preference</dt><dd>{a.product ? `${a.product.partner_name} — ${a.product.name}` : "None (routes to sandbox in MVP)"}</dd></div>
                <div><dt className="text-muted">Co-applicants</dt><dd>{a.coApplicants.map((c) => `${c.full_name} (${c.relationship}, ${formatINR(c.monthly_net_income)})`).join("; ") || "None"}</dd></div>
                <div><dt className="text-muted">Contact</dt><dd className="num">{a.applicant ? `${a.applicant.phone}${a.applicant.email ? `, ${a.applicant.email}` : ""}` : "—"}</dd></div>
              </dl>
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <h2 className="border-b border-line px-5 py-3 text-lg">Documents</h2>
            {!canDocs ? <p className="px-5 py-4 text-sm text-muted">Your role doesn&apos;t include document access.</p> : (
              <ul className="divide-y divide-line">
                {checklist.map((c) => (
                  <li key={c.key} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold">{c.label} {c.required ? null : <span className="text-xs font-normal text-muted">(optional)</span>}</p>
                        <p className="text-sm text-muted">{c.latest ? `${c.latest.original_filename}, v${c.latest.version}, uploaded ${dt.format(c.latest.created_at)}` : "Not uploaded"}</p>
                        {c.latest?.review_note && <p className="text-sm text-red">Note: {c.latest.review_note}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={c.state === "accepted" ? "success" : c.state === "missing" ? "warn" : c.state === "uploaded" ? "info" : "danger"}>{c.state}</Badge>
                        {c.latest && c.state !== "blocked" && <ViewDocButton id={c.latest.id} />}
                      </div>
                    </div>
                    {c.latest && c.latest.review_status === "pending" && c.latest.scan_status === "clean" && can(r, "documents.review") && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <ActionForm action={reviewDocAction.bind(null, id, c.latest.id)} submitLabel="Accept" variant="outline">
                          <input type="hidden" name="decision" value="accepted" />
                        </ActionForm>
                        <ActionForm action={reviewDocAction.bind(null, id, c.latest.id)} submitLabel="Reject and ask again" variant="danger">
                          <input type="hidden" name="decision" value="rejected" />
                          <Input name="note" placeholder="Reason shown to the customer" required className="h-9" />
                        </ActionForm>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel className="p-5">
            <h2 className="mb-4 text-lg">Progress and history</h2>
            <Timeline status={app.status} history={a.history} />
          </Panel>

          {(a.submissions.length > 0 || a.lenderEvents.length > 0) && (
            <Panel className="overflow-hidden">
              <h2 className="border-b border-line px-5 py-3 text-lg">Lender integration</h2>
              <table className="data-table">
                <thead><tr><th>Partner</th><th>Status</th><th>Lender reference</th><th className="text-right">Attempts</th><th>Last error</th></tr></thead>
                <tbody>{a.submissions.map((s) => <tr key={s.id}><td>{s.partner}</td><td>{s.status}</td><td className="num">{s.external_reference ?? "—"}</td><td className="num text-right">{s.attempts}</td><td className="text-red">{s.last_error ?? ""}</td></tr>)}</tbody>
              </table>
              {a.lenderEvents.length > 0 && (
                <ul className="divide-y divide-line border-t border-line text-sm">
                  {a.lenderEvents.map((e, i) => <li key={i} className="px-5 py-2"><span className="font-semibold">{e.lender_status}</span> → {e.mapped_status ?? "not mapped"} <span className="text-muted">{dt.format(e.occurred_at)}{e.message ? `, ${e.message}` : ""}</span></li>)}
                </ul>
              )}
            </Panel>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel className="overflow-hidden">
              <h2 className="border-b border-line px-5 py-3 text-lg">Consents</h2>
              {a.consents.length === 0 ? <p className="px-5 py-3 text-sm text-muted">None recorded.</p> : (
                <ul className="divide-y divide-line text-sm">{a.consents.map((c, i) => <li key={i} className="px-5 py-2">{c.consent_type.replace(/_/g, " ")} <span className="text-muted">v{c.consent_version}, {dt.format(c.granted_at)}{c.withdrawn_at ? `, withdrawn ${dt.format(c.withdrawn_at)}` : ""}</span></li>)}</ul>
              )}
            </Panel>
            {a.auditTrail.length > 0 && (
              <Panel className="overflow-hidden">
                <h2 className="border-b border-line px-5 py-3 text-lg">Audit trail</h2>
                <ul className="max-h-72 divide-y divide-line overflow-auto text-sm">{a.auditTrail.map((l, i) => <li key={i} className="px-5 py-2"><span className="font-mono text-xs">{l.action}</span> <span className="text-muted">{l.actor ?? "system"}, {dt.format(l.created_at)}</span></li>)}</ul>
              </Panel>
            )}
          </div>
        </div>

        <aside className="space-y-6">
          {canEdit && nexts.length > 0 && (
            <Panel className="p-5">
              <h2 className="mb-3 text-base">Move stage</h2>
              <ActionForm action={statusAction.bind(null, id)} submitLabel="Update stage">
                <Select name="to" className="h-9">{nexts.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}</Select>
                <Input name="note" placeholder="Note for the history (optional)" className="h-9" />
              </ActionForm>
              <p className="mt-3 text-xs text-muted">Lender decisions (review, approval, decline, disbursal) can only come from the lender&apos;s own update.</p>
            </Panel>
          )}
          {can(r, "applications.submit_to_lender") && app.status === "verification_in_progress" && (
            <Panel className="p-5">
              <h2 className="mb-1 text-base">Send to lender</h2>
              <p className="mb-3 text-sm text-muted">Sends a minimised file to {a.product?.partner_name ?? "the sandbox lender"}. Only authorised, integrated partners can receive applications.</p>
              <ActionForm action={submitToLenderAction.bind(null, id)} submitLabel="Send to lender" variant="blue" confirm="Send this application to the lender now?" />
            </Panel>
          )}
          {can(r, "sandbox.simulate") && sandboxSub?.partner.includes("Sandbox") && (
            <Panel className="border-amber/40 p-5">
              <h2 className="mb-1 text-base">Sandbox lender</h2>
              <p className="mb-3 text-sm text-muted">Simulate what the sandbox lender would report. Delivered through the real signed-webhook path. Never available for real lenders.</p>
              <ActionForm action={simulateAction.bind(null, id)} submitLabel="Deliver sandbox update" variant="outline">
                <Select name="lenderStatus" className="h-9">
                  <option value="under_review">Under review</option>
                  <option value="info_required">More information required</option>
                  <option value="sanctioned">Sanctioned</option>
                  <option value="rejected">Rejected</option>
                  <option value="disbursed">Disbursed</option>
                </Select>
                <Input name="message" placeholder="Message (optional)" className="h-9" />
              </ActionForm>
            </Panel>
          )}
          {canEdit && (
            <Panel className="p-5">
              <h2 className="mb-3 text-base">Request information</h2>
              <ActionForm action={requestInfoAction.bind(null, id)} submitLabel="Send request">
                <Input name="title" placeholder="What's needed" className="h-9" required />
                <Textarea name="detail" placeholder="Details for the customer" className="min-h-16" />
                <Select name="docType" className="h-9"><option value="">Not a document</option>{Object.values(DOC_TYPES).map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</Select>
              </ActionForm>
            </Panel>
          )}
          {staff.length > 0 && (
            <Panel className="p-5">
              <h2 className="mb-3 text-base">Owner</h2>
              <ActionForm action={assignAction.bind(null, id)} submitLabel="Save owner" variant="outline">
                <Select name="assignee" defaultValue={a.assignment?.assignee_user_id ?? ""} className="h-9">
                  <option value="">Unassigned</option>
                  {staff.filter((s) => s.roles.some((x) => ["loan_officer", "operations_manager", "super_admin"].includes(x))).map((s) => <option key={s.id} value={s.id}>{s.full_name ?? s.phone}</option>)}
                </Select>
              </ActionForm>
            </Panel>
          )}
          <Panel className="p-5">
            <h2 className="mb-3 text-base">Internal notes</h2>
            {can(r, "applications.notes") && (
              <ActionForm action={noteAction.bind(null, id)} submitLabel="Add note" variant="outline" className="mb-4">
                <Textarea name="body" placeholder="Visible to staff only" className="min-h-16" />
              </ActionForm>
            )}
            {a.notes.length === 0 ? <p className="text-sm text-muted">No notes yet.</p> : (
              <ul className="space-y-3 text-sm">{a.notes.map((n) => <li key={n.id} className="border-l-2 border-line pl-3"><p className="whitespace-pre-wrap">{n.body}</p><p className="text-xs text-muted">{n.author}, {dt.format(n.created_at)}</p></li>)}</ul>
            )}
          </Panel>
          <Panel className="p-5">
            <h2 className="mb-3 text-base">Open tasks</h2>
            {a.tasks.filter((t) => t.status === "open").length === 0 ? <p className="text-sm text-muted">None.</p> : (
              <ul className="space-y-2 text-sm">{a.tasks.filter((t) => t.status === "open").map((t) => <li key={t.id}><Badge tone={t.responsible === "customer" ? "warn" : "info"}>{t.responsible}</Badge> {t.title}</li>)}</ul>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}
