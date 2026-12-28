"use client";
import { useState } from "react";
import { saveLandingAction } from "@/app/actions/seo";
import { Field, Input, Textarea } from "@/components/ui";
import { Count, ScorePanel, SearchPreview, SeoForm } from "./SeoParts";

export interface LandingInitial {
  focusKeyword: string;
  slug: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  body: string;
  faqs: string;
  ctaLabel: string;
  ctaHref: string;
  published: boolean;
}

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s-]/g, "").trim().replace(/[\s-]+/g, "-").slice(0, 80).replace(/-+$/, "");
const plain = (s: string) => s.replace(/^#{2,3} /gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function LandingEditor({ id, siteUrl, initial }: { id: string | null; siteUrl: string; initial: LandingInitial }) {
  const [v, setV] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(!!initial.slug);
  const set = (k: keyof LandingInitial) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value;
    setV((s) => {
      const next = { ...s, [k]: value };
      if (k === "focusKeyword" && typeof value === "string" && !id) {
        if (!slugTouched) next.slug = slugify(value);
        if (!s.heading || s.heading === cap(s.focusKeyword)) next.heading = cap(value);
        if (!s.title || s.title === cap(s.focusKeyword)) next.title = cap(value);
      }
      return next;
    });
  };
  const slug = v.slug || slugify(v.focusKeyword);
  const text = [v.heading, v.intro, plain(v.body), v.faqs].join("\n");

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
      <SeoForm action={saveLandingAction.bind(null, id)} submitLabel={id ? "Save landing page" : "Create landing page"}>
        <fieldset className="space-y-4 rounded-lg border border-line bg-paper p-5">
          <legend className="px-1 font-display text-lg font-semibold">Keyword and address</legend>
          <Field label="Google search keyword" htmlFor="focusKeyword" hint="The exact phrase people type, e.g. home loan for self employed in hyderabad.">
            <Input id="focusKeyword" name="focusKeyword" value={v.focusKeyword} onChange={set("focusKeyword")} required maxLength={100} />
          </Field>
          <Field label="Page address" htmlFor="slug" hint={`${siteUrl}/${slug || "…"}`}>
            <Input id="slug" name="slug" value={v.slug} onChange={(e) => { setSlugTouched(true); set("slug")(e); }} maxLength={80} placeholder={slugify(v.focusKeyword)} />
          </Field>
        </fieldset>

        <fieldset className="space-y-4 rounded-lg border border-line bg-paper p-5">
          <legend className="px-1 font-display text-lg font-semibold">Search result</legend>
          <Field label="Page title" htmlFor="title" hint={<Count value={v.title} ideal={[30, 60]} />}>
            <Input id="title" name="title" value={v.title} onChange={set("title")} required maxLength={120} />
          </Field>
          <Field label="Meta description" htmlFor="description" hint={<Count value={v.description} ideal={[120, 160]} />}>
            <Textarea id="description" name="description" value={v.description} onChange={set("description")} required maxLength={320} rows={3} />
          </Field>
        </fieldset>

        <fieldset className="space-y-4 rounded-lg border border-line bg-paper p-5">
          <legend className="px-1 font-display text-lg font-semibold">Page content</legend>
          <Field label="Main heading (H1)" htmlFor="heading">
            <Input id="heading" name="heading" value={v.heading} onChange={set("heading")} required maxLength={120} />
          </Field>
          <Field label="Opening paragraph" htmlFor="intro" hint="Answer the searcher's question straight away, using the keyword naturally.">
            <Textarea id="intro" name="intro" value={v.intro} onChange={set("intro")} rows={3} maxLength={2000} />
          </Field>
          <Field label="Body" htmlFor="body" hint="Plain text. ## heading, - bullet, **bold**, [link](/emi-calculator). Aim for 300+ words of genuinely useful detail.">
            <Textarea id="body" name="body" value={v.body} onChange={set("body")} rows={14} maxLength={30000} />
          </Field>
          <Field label="FAQs" htmlFor="faqs" hint="Question on one line, answer below it, blank line between FAQs.">
            <Textarea id="faqs" name="faqs" value={v.faqs} onChange={set("faqs")} rows={8} />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Button text" htmlFor="ctaLabel" hint="Default: Check your eligibility">
              <Input id="ctaLabel" name="ctaLabel" value={v.ctaLabel} onChange={set("ctaLabel")} maxLength={40} />
            </Field>
            <Field label="Button link" htmlFor="ctaHref" hint="A page on this site, e.g. /apply?purpose=purchase">
              <Input id="ctaHref" name="ctaHref" value={v.ctaHref} onChange={set("ctaHref")} placeholder="/home-loan-eligibility-calculator" />
            </Field>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="published" checked={v.published} onChange={set("published")} className="mt-1" />
            <span><strong>Published.</strong> Visible to visitors and listed in the sitemap. Leave off to keep it as a draft.</span>
          </label>
        </fieldset>
      </SeoForm>

      <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
        <SearchPreview url={`${siteUrl}/${slug}`} title={v.title} description={v.description} />
        <ScorePanel input={{ path: `/${slug}`, title: v.title, description: v.description, focusKeyword: v.focusKeyword, heading: v.heading, text }} />
      </aside>
    </div>
  );
}
