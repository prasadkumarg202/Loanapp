import "server-only";
import type { SeoPageDefault } from "@/content/seo-pages";
import { analyzeSeo } from "@/lib/seo-score";
import type { Faq, LandingRow, SeoPageRow } from "./service";

const plain = (s: string) => s.replace(/^#{2,3} /gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
export const faqsToText = (faqs: Faq[]) => faqs.map((f) => `${f.q}\n${f.a}`).join("\n\n");

export function scorePage(d: SeoPageDefault, o: SeoPageRow | undefined) {
  return analyzeSeo({
    path: d.path,
    title: o?.title || d.title,
    description: o?.description || d.description,
    focusKeyword: o?.focus_keyword || "",
    heading: d.title,
    text: [d.text, o?.content_heading ?? "", plain(o?.content_body ?? ""), faqsToText(o?.faqs ?? [])].join("\n"),
    noindex: o?.noindex,
    textIsComplete: d.textIsComplete,
  });
}

export function scoreLanding(l: LandingRow) {
  return analyzeSeo({
    path: `/${l.slug}`,
    title: l.title,
    description: l.description,
    focusKeyword: l.focus_keyword,
    heading: l.heading,
    text: [l.heading, l.intro, plain(l.body), faqsToText(l.faqs)].join("\n"),
  });
}
