import Link from "next/link";
import { ScoreBadge } from "@/components/admin/seo/SeoParts";
import { Badge, Button, EmptyState, Notice, Panel } from "@/components/ui";
import { requireStaff } from "@/server/auth/session";
import { scoreLanding } from "@/server/seo/scoring";
import { adminSeoOverview } from "@/server/seo/service";

export const metadata = { title: "Keyword landing pages" };

export default async function LandingListPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const actor = await requireStaff(["super_admin", "seo_manager"]);
  const { landings } = await adminSeoOverview(actor);
  const { deleted } = await searchParams;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-muted">A landing page targets one Google search phrase with its own address, title, heading and useful text. It appears in the sitemap as soon as it’s published.</p>
        <Button asChild><Link href="/admin/seo/landing/new">New landing page</Link></Button>
      </div>
      {deleted && <Notice tone="success">Landing page deleted.</Notice>}
      {landings.length === 0 ? (
        <EmptyState title="No landing pages yet" body="Start from a keyword, e.g. 'home loan for self employed' or 'plot loan in Hyderabad'." action={<Button asChild><Link href="/admin/seo/landing/new">Create the first one</Link></Button>} />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="data-table min-w-[760px]">
            <thead><tr><th>Page</th><th>Keyword</th><th>Status</th><th>Score</th><th>Updated</th><th></th></tr></thead>
            <tbody>
              {landings.map((l) => (
                <tr key={l.id}>
                  <td><span className="font-semibold">{l.heading}</span><span className="block text-xs text-muted">/{l.slug}</span></td>
                  <td>{l.focus_keyword}</td>
                  <td><Badge tone={l.published ? "success" : "neutral"}>{l.published ? "Live" : "Draft"}</Badge></td>
                  <td><ScoreBadge score={scoreLanding(l).score} /></td>
                  <td className="num text-sm">{new Date(l.updated_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</td>
                  <td className="space-x-3"><Link href={`/admin/seo/landing/${l.id}`}>Edit</Link>{l.published && <a href={`/${l.slug}`} target="_blank" rel="noopener">View</a>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
