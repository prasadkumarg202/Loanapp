import Link from "next/link";
import { notFound } from "next/navigation";
import { resetPageAction, searchConsoleAction } from "@/app/actions/seo";
import { PageEditor } from "@/components/admin/seo/PageEditor";
import { ConfirmSubmit } from "@/components/admin/seo/SeoParts";
import { Button, Notice } from "@/components/ui";
import { seoDefaultFor } from "@/content/seo-pages";
import { requireStaff } from "@/server/auth/session";
import { faqsToText } from "@/server/seo/scoring";
import { absoluteUrl, adminGetPage } from "@/server/seo/service";

export const metadata = { title: "Edit page SEO" };

export default async function EditSeoPage({ searchParams }: { searchParams: Promise<{ path?: string; reset?: string }> }) {
  const actor = await requireStaff(["super_admin", "seo_manager"]);
  const { path = "", reset } = await searchParams;
  const d = seoDefaultFor(path);
  if (!d) notFound();
  const o = await adminGetPage(actor, path);
  const url = absoluteUrl(path);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm"><Link href="/admin/seo">← All pages</Link></p>
          <h2 className="mt-1 text-2xl">{d.label}</h2>
          <p className="text-sm text-muted"><a href={path} target="_blank" rel="noopener">{url}</a></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <form action={searchConsoleAction.bind(null, path)}><Button type="submit" variant="outline" size="sm">Request indexing in Google</Button></form>
          {o && <form action={resetPageAction.bind(null, path)}><ConfirmSubmit variant="ghost" label="Reset to built-in" confirm="Remove all custom SEO for this page (title, description, keywords, extra content, FAQs)?" /></form>}
        </div>
      </div>
      {reset && <Notice tone="success">Custom SEO removed; the page uses its built-in title and description again.</Notice>}
      <PageEditor
        key={path}
        path={path}
        url={url}
        defaults={{ title: d.title, description: d.description, text: d.text, heading: d.title, textIsComplete: d.textIsComplete }}
        initial={{
          title: o?.title ?? "",
          description: o?.description ?? "",
          focusKeyword: o?.focus_keyword ?? "",
          keywords: (o?.keywords ?? []).join(", "),
          canonicalUrl: o?.canonical_url ?? "",
          ogImageUrl: o?.og_image_url ?? "",
          noindex: o?.noindex ?? false,
          contentHeading: o?.content_heading ?? "",
          contentBody: o?.content_body ?? "",
          faqs: faqsToText(o?.faqs ?? []),
        }}
      />
    </div>
  );
}
