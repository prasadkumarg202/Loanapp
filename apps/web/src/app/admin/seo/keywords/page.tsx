import Link from "next/link";
import { addKeywordAction, assignKeywordAction, deleteKeywordAction } from "@/app/actions/seo";
import { ConfirmSubmit, SeoForm } from "@/components/admin/seo/SeoParts";
import { EmptyState, Field, Input, Panel, Select } from "@/components/ui";
import { SEO_PAGE_DEFAULTS } from "@/content/seo-pages";
import { requireStaff } from "@/server/auth/session";
import { adminSeoOverview } from "@/server/seo/service";

export const metadata = { title: "Keywords" };

function PageOptions({ landings }: { landings: { slug: string; heading: string }[] }) {
  const groups = [...new Set(SEO_PAGE_DEFAULTS.map((p) => p.group))];
  return (
    <>
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {SEO_PAGE_DEFAULTS.filter((p) => p.group === g).map((p) => <option key={p.path} value={p.path}>{p.label} ({p.path})</option>)}
        </optgroup>
      ))}
      {landings.length > 0 && (
        <optgroup label="Keyword landing pages">
          {landings.map((l) => <option key={l.slug} value={`/${l.slug}`}>{l.heading} (/{l.slug})</option>)}
        </optgroup>
      )}
    </>
  );
}

export default async function KeywordsPage() {
  const actor = await requireStaff(["super_admin", "seo_manager"]);
  const { keywords, landings, pages } = await adminSeoOverview(actor);
  const focusOf = new Map(pages.map((p) => [p.path, p.focus_keyword?.toLowerCase()]));
  for (const l of landings) focusOf.set(`/${l.slug}`, l.focus_keyword.toLowerCase());
  const label = (path: string) => SEO_PAGE_DEFAULTS.find((p) => p.path === path)?.label ?? landings.find((l) => `/${l.slug}` === path)?.heading ?? path;

  return (
    <div className="space-y-6">
      <Panel className="p-5">
        <h2 className="text-xl">Add a Google search keyword</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Give each keyword one home: either attach it to an existing page (it’s added to that page’s keywords, then use it in the title, description and extra text), or create a dedicated landing page for it.
        </p>
        <SeoForm action={addKeywordAction} submitLabel="Add keyword" className="mt-4">
          <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
            <Field label="Keyword" htmlFor="keyword" hint="e.g. home loan interest rate for women">
              <Input id="keyword" name="keyword" required maxLength={100} />
            </Field>
            <Field label="What to do with it" htmlFor="intent">
              <Select id="intent" name="intent" defaultValue="assign">
                <option value="assign">Attach to an existing page (choose below)</option>
                <option value="landing">Create a new landing page for it</option>
              </Select>
            </Field>
            <Field label="Page" htmlFor="target" hint="Ignored when creating a landing page.">
              <Select id="target" name="target" defaultValue="">
                <option value="">Not yet decided (just track it)</option>
                <PageOptions landings={landings} />
              </Select>
            </Field>
            <Field label="Notes (optional)" htmlFor="notes" hint="e.g. monthly searches, competitor ranking">
              <Input id="notes" name="notes" maxLength={500} />
            </Field>
          </div>
        </SeoForm>
      </Panel>

      {keywords.length === 0 ? (
        <EmptyState title="No keywords yet" body="Add the phrases your customers search for. Tip: Google Search Console's Performance report shows the searches you already appear for." />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="data-table min-w-[880px]">
            <thead><tr><th>Keyword</th><th>Assigned page</th><th>Used as focus keyword?</th><th>Change page</th><th></th></tr></thead>
            <tbody>
              {keywords.map((k) => {
                const isFocus = k.target_path ? focusOf.get(k.target_path) === k.keyword.toLowerCase() : false;
                return (
                  <tr key={k.id}>
                    <td><span className="font-semibold">{k.keyword}</span>{k.notes && <span className="block text-xs text-muted">{k.notes}</span>}</td>
                    <td>{k.target_path ? <>{label(k.target_path)}<span className="block text-xs text-muted">{k.target_path}</span></> : <span className="text-muted">Not assigned</span>}</td>
                    <td>
                      {k.target_path ? (
                        isFocus ? "Yes" : (
                          SEO_PAGE_DEFAULTS.some((p) => p.path === k.target_path)
                            ? <Link href={`/admin/seo/edit?path=${encodeURIComponent(k.target_path)}`}>Secondary. Open page SEO</Link>
                            : "Secondary"
                        )
                      ) : (
                        <Link href={`/admin/seo/landing/new?keyword=${encodeURIComponent(k.keyword)}`}>Create landing page</Link>
                      )}
                    </td>
                    <td>
                      <SeoForm action={assignKeywordAction.bind(null, k.id)} submitLabel="Move" variant="outline" className="flex flex-wrap items-center gap-2 space-y-0">
                        <Select name="target" defaultValue={k.target_path ?? ""} className="h-8 w-56 text-sm" aria-label={`Page for ${k.keyword}`}>
                          <option value="">Not assigned</option>
                          <PageOptions landings={landings} />
                        </Select>
                      </SeoForm>
                    </td>
                    <td><form action={deleteKeywordAction.bind(null, k.id)}><ConfirmSubmit variant="ghost" label="Remove" confirm={`Remove "${k.keyword}" from the list? (It stays in any page title or text where you used it.)`} /></form></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
