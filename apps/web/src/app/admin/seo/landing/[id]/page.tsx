import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteLandingAction, searchConsoleAction } from "@/app/actions/seo";
import { LandingEditor } from "@/components/admin/seo/LandingEditor";
import { ConfirmSubmit } from "@/components/admin/seo/SeoParts";
import { Button, Notice } from "@/components/ui";
import { brand } from "@/lib/brand";
import { requireStaff } from "@/server/auth/session";
import { faqsToText } from "@/server/seo/scoring";
import { adminGetLanding } from "@/server/seo/service";

export const metadata = { title: "Edit landing page" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditLandingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const actor = await requireStaff(["super_admin", "seo_manager"]);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const l = await adminGetLanding(actor, id);
  if (!l) notFound();
  const { created } = await searchParams;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm"><Link href="/admin/seo/landing">← Landing pages</Link></p>
          <h2 className="mt-1 text-2xl">{l.heading}</h2>
          <p className="text-sm text-muted">{l.published ? <a href={`/${l.slug}`} target="_blank" rel="noopener">{brand.siteUrl}/{l.slug}</a> : "Draft: not visible to visitors"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {l.published && <form action={searchConsoleAction.bind(null, `/${l.slug}`)}><Button type="submit" size="sm" variant="outline">Request indexing in Google</Button></form>}
          <form action={deleteLandingAction.bind(null, l.id)}><ConfirmSubmit label="Delete" confirm={`Delete /${l.slug}? This can't be undone. Visitors and Google will get "page not found".`} /></form>
        </div>
      </div>
      {created && <Notice tone="success">Landing page created{l.published ? ` and live at /${l.slug}` : " as a draft"}.</Notice>}
      <LandingEditor
        key={l.id}
        id={l.id}
        siteUrl={brand.siteUrl}
        initial={{
          focusKeyword: l.focus_keyword,
          slug: l.slug,
          title: l.title,
          description: l.description,
          heading: l.heading,
          intro: l.intro,
          body: l.body,
          faqs: faqsToText(l.faqs),
          ctaLabel: l.cta_label ?? "",
          ctaHref: l.cta_href ?? "",
          published: l.published,
        }}
      />
    </div>
  );
}
