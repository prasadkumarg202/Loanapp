import { lowScoreAction, partnerAction, publishAction, rateAction } from "@/app/actions/admin";
import { ActionForm } from "@/components/admin/ActionForm";
import { Badge, Button, Input, Notice, Panel, Select } from "@/components/ui";
import { purposeLabel } from "@/lib/domain";
import { listCatalogue } from "@/server/admin/service";
import { can } from "@/server/auth/permissions";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "Lenders and rates" };

export default async function LendersPage() {
  const actor = await requireStaff(["super_admin", "operations_manager", "partner_manager", "auditor"]);
  const { partners, products } = await listCatalogue(actor);
  const manage = can(actor.roles, "lenders.manage");
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl">Lenders and rates</h1>
        <p className="mt-2 max-w-3xl text-muted">Every published rate needs a source and the date it was checked before it can be marked verified. Rates are append-only: each change adds a record, so the history stays auditable. Mark a product as considering low credit scores only when the lender has confirmed it in writing.</p>
      </div>
      <Notice tone="warn" title="All current lenders are fictional demo data">Replace them with authorised partners before launch. A partner can receive applications only when it is authorised and has a registered, live adapter.</Notice>

      <Panel className="overflow-x-auto">
        <table className="data-table min-w-[820px]">
          <thead><tr><th>Partner</th><th>Type</th><th>Authorisation</th><th>Integration</th><th>Shown publicly</th>{manage && <th></th>}</tr></thead>
          <tbody>
            {partners.map((p) => (
              <tr key={p.id}>
                <td className="font-semibold">{p.name}</td>
                <td>{p.lender_type.replace(/_/g, " ")}</td>
                <td><Badge tone={p.authorization_status === "authorized" ? "success" : p.authorization_status === "sandbox" ? "info" : "warn"}>{p.authorization_status.replace(/_/g, " ")}</Badge></td>
                <td>{p.integration_status}{p.adapter_key ? <span className="text-muted"> ({p.adapter_key})</span> : null}</td>
                <td>{p.display_allowed ? "Yes" : "No"}</td>
                {manage && (
                  <td>
                    {p.lender_type !== "sandbox" && (
                      <ActionForm action={partnerAction.bind(null, p.id)} submitLabel="Save" variant="outline" className="flex flex-wrap items-center gap-2 space-y-0">
                        <Select name="authorization" defaultValue={p.authorization_status} className="h-8 w-40 text-sm">
                          <option value="not_authorized">Not authorised</option><option value="in_discussion">In discussion</option><option value="authorized">Authorised</option>
                        </Select>
                        <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="displayAllowed" defaultChecked={p.display_allowed} />Show</label>
                      </ActionForm>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <div className="space-y-4">
        <h2 className="text-2xl">Products</h2>
        {products.map((p) => (
          <Panel key={p.id} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-display text-lg font-semibold">{p.partner} — {p.name}</p>
                <p className="text-sm text-muted">{p.purposes.map(purposeLabel).join(", ")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={p.data_status === "verified" ? "success" : "warn"}>{p.data_status}</Badge>
                <Badge tone={p.is_published ? "info" : "neutral"}>{p.is_published ? "Published" : "Hidden"}</Badge>
                {p.considers_low_credit_score && <Badge tone="info">Considers low scores</Badge>}
                {manage && (
                  <form action={lowScoreAction.bind(null, p.id, !p.considers_low_credit_score)}>
                    <Button type="submit" size="sm" variant="ghost">{p.considers_low_credit_score ? "Remove low-score flag" : "Mark: considers low scores"}</Button>
                  </form>
                )}
                {manage && (
                  <form action={publishAction.bind(null, p.id, !p.is_published)}>
                    <Button type="submit" size="sm" variant="ghost">{p.is_published ? "Unpublish" : "Publish"}</Button>
                  </form>
                )}
              </div>
            </div>
            <p className="num mt-3 text-sm">
              Current rate: <strong>{p.rate_min ?? "—"}% – {p.rate_max ?? "—"}%</strong> from {p.effective_from ?? "—"}.{" "}
              {p.source_url ? <a href={p.source_url} target="_blank" rel="noopener noreferrer">Source</a> : <span className="text-muted">No source</span>}
              {p.verified_on ? <span className="text-muted">, checked {p.verified_on}</span> : null}
            </p>
            {manage && (
              <details className="mt-4 rounded-md border border-line">
                <summary className="cursor-pointer px-4 py-2 text-sm font-semibold">Record a rate change</summary>
                <ActionForm action={rateAction.bind(null, p.id)} submitLabel="Add rate record" className="p-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-sm"><span className="mb-1 block">Minimum %</span><Input name="rateMin" inputMode="decimal" required className="h-9" /></label>
                    <label className="text-sm"><span className="mb-1 block">Maximum %</span><Input name="rateMax" inputMode="decimal" required className="h-9" /></label>
                    <label className="text-sm"><span className="mb-1 block">Effective from</span><Input name="effectiveFrom" type="date" defaultValue={today} required className="h-9" /></label>
                    <label className="text-sm sm:col-span-2"><span className="mb-1 block">Source URL (lender&apos;s published page)</span><Input name="sourceUrl" type="url" placeholder="https://" className="h-9" /></label>
                    <label className="text-sm"><span className="mb-1 block">Checked on</span><Input name="verifiedOn" type="date" className="h-9" /></label>
                    <label className="text-sm"><span className="mb-1 block">Data status</span>
                      <Select name="dataStatus" defaultValue="unverified" className="h-9"><option value="illustrative">Illustrative</option><option value="unverified">Unverified</option><option value="verified">Verified</option></Select>
                    </label>
                    <label className="text-sm sm:col-span-2"><span className="mb-1 block">Note</span><Input name="note" className="h-9" /></label>
                  </div>
                </ActionForm>
              </details>
            )}
          </Panel>
        ))}
      </div>
    </div>
  );
}
