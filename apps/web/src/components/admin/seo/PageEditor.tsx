"use client";
import { useState } from "react";
import { savePageAction } from "@/app/actions/seo";
import { Field, Input, Textarea } from "@/components/ui";
import { Count, ScorePanel, SearchPreview, SeoForm } from "./SeoParts";

export interface PageEditorProps {
  path: string;
  url: string;
  defaults: { title: string; description: string; text: string; heading: string; textIsComplete?: boolean };
  initial: {
    title: string;
    description: string;
    focusKeyword: string;
    keywords: string;
    canonicalUrl: string;
    ogImageUrl: string;
    noindex: boolean;
    contentHeading: string;
    contentBody: string;
    faqs: string;
  };
}

const plain = (s: string) => s.replace(/^#{2,3} /gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

export function PageEditor({ path, url, defaults, initial }: PageEditorProps) {
  const [v, setV] = useState(initial);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV((s) => ({ ...s, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));
  const effTitle = v.title || defaults.title;
  const effDesc = v.description || defaults.description;
  const text = [defaults.text, v.contentHeading, plain(v.contentBody), v.faqs].join("\n");

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
      <SeoForm action={savePageAction.bind(null, path)} submitLabel="Save SEO for this page">
        <fieldset className="space-y-4 rounded-lg border border-line bg-paper p-5">
          <legend className="px-1 font-display text-lg font-semibold">Search result</legend>
          <Field label="Focus keyword" htmlFor="focusKeyword" hint="The main Google search phrase this page should be found for, e.g. home loan emi calculator.">
            <Input id="focusKeyword" name="focusKeyword" value={v.focusKeyword} onChange={set("focusKeyword")} maxLength={100} />
          </Field>
          <Field label="Page title" htmlFor="title" hint={<><Count value={effTitle} ideal={[30, 60]} />{!v.title && " · using the built-in title"}</>}>
            <Input id="title" name="title" value={v.title} onChange={set("title")} placeholder={defaults.title} maxLength={120} />
          </Field>
          <Field label="Meta description" htmlFor="description" hint={<><Count value={effDesc} ideal={[120, 160]} />{!v.description && " · using the built-in description"}</>}>
            <Textarea id="description" name="description" value={v.description} onChange={set("description")} placeholder={defaults.description} maxLength={320} rows={3} />
          </Field>
          <Field label="More keywords" htmlFor="keywords" hint="Related phrases, separated by commas. Use them naturally in the text below too.">
            <Input id="keywords" name="keywords" value={v.keywords} onChange={set("keywords")} />
          </Field>
        </fieldset>

        <fieldset className="space-y-4 rounded-lg border border-line bg-paper p-5">
          <legend className="px-1 font-display text-lg font-semibold">Extra content on this page</legend>
          <p className="text-sm text-muted">Shown at the bottom of the page. This is the right way to work keywords into a page: useful text that answers what searchers want to know.</p>
          <Field label="Section heading" htmlFor="contentHeading">
            <Input id="contentHeading" name="contentHeading" value={v.contentHeading} onChange={set("contentHeading")} maxLength={120} placeholder="e.g. How to use the EMI calculator" />
          </Field>
          <Field label="Section text" htmlFor="contentBody" hint="Plain text. Start a line with ## for a heading or - for a bullet. **bold**, [link](/emi-calculator).">
            <Textarea id="contentBody" name="contentBody" value={v.contentBody} onChange={set("contentBody")} rows={10} maxLength={20000} />
          </Field>
          <Field label="FAQs" htmlFor="faqs" hint="Question on one line, the answer on the next line(s), a blank line between FAQs. These also become FAQ rich results data.">
            <Textarea id="faqs" name="faqs" value={v.faqs} onChange={set("faqs")} rows={8} placeholder={"What is EMI?\nEMI is the fixed monthly payment that repays your loan with interest.\n\nCan I prepay?\nYes. Floating-rate home loans for individuals carry no prepayment charge."} />
          </Field>
        </fieldset>

        <details className="rounded-lg border border-line bg-paper p-5">
          <summary className="cursor-pointer font-display text-lg font-semibold">Advanced</summary>
          <div className="mt-4 space-y-4">
            <Field label="Canonical URL" htmlFor="canonicalUrl" hint={`Leave empty to use ${path}. Only change this if another URL has the same content.`}>
              <Input id="canonicalUrl" name="canonicalUrl" value={v.canonicalUrl} onChange={set("canonicalUrl")} placeholder={path} />
            </Field>
            <Field label="Social share image" htmlFor="ogImageUrl" hint="https:// link to a 1200×630 image shown when the page is shared on WhatsApp, Facebook or X.">
              <Input id="ogImageUrl" name="ogImageUrl" value={v.ogImageUrl} onChange={set("ogImageUrl")} placeholder="https://…" />
            </Field>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="noindex" checked={v.noindex} onChange={set("noindex")} className="mt-1" />
              <span><strong>Hide from search engines (noindex).</strong> Also removes the page from the sitemap.</span>
            </label>
          </div>
        </details>
      </SeoForm>

      <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
        <SearchPreview url={url} title={effTitle} description={effDesc} />
        <ScorePanel input={{ path, title: effTitle, description: effDesc, focusKeyword: v.focusKeyword, heading: defaults.heading, text, noindex: v.noindex, textIsComplete: defaults.textIsComplete }} />
      </aside>
    </div>
  );
}
