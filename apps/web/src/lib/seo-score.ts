/**
 * SEO checker used by the admin panel (live, in the browser) and on the
 * server. Checks are on-page basics Google documents publicly; a high score
 * means the page is well formed, not that it will rank.
 */
export interface SeoInput {
  title: string;
  description: string;
  focusKeyword: string;
  heading: string;
  text: string;
  path: string;
  noindex?: boolean;
  /** False when `text` is only a summary, not the page's full text (calculator and main pages): length and density aren't judged. */
  textIsComplete?: boolean;
}

export type CheckStatus = "pass" | "warn" | "fail";
export interface SeoCheck {
  id: string;
  status: CheckStatus;
  label: string;
  hint?: string;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKC").replace(/\s+/g, " ").trim();
const words = (s: string) => norm(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function occurrences(haystack: string, needle: string): number {
  const h = norm(haystack);
  const n = norm(needle);
  if (!n) return 0;
  let count = 0;
  let i = h.indexOf(n);
  while (i !== -1) {
    count++;
    i = h.indexOf(n, i + n.length);
  }
  return count;
}

export function analyzeSeo(input: SeoInput): { score: number; checks: SeoCheck[] } {
  const checks: SeoCheck[] = [];
  const kw = input.focusKeyword.trim();
  const add = (id: string, status: CheckStatus, label: string, hint?: string) => checks.push({ id, status, label, hint });

  if (input.noindex) add("noindex", "warn", "This page is hidden from search engines (noindex).", "Turn off noindex if you want it to appear in Google.");

  const tl = input.title.trim().length;
  if (tl === 0) add("title", "fail", "No title.", "Write a title of about 30–60 characters.");
  else if (tl < 30) add("title", "warn", `Title is short (${tl} characters).`, "Aim for 30–60 characters so it fills the search result line.");
  else if (tl > 60) add("title", "warn", `Title may be cut off in Google (${tl} characters).`, "Keep it under about 60 characters; put the important words first.");
  else add("title", "pass", `Title length is good (${tl} characters).`);

  const dl = input.description.trim().length;
  if (dl === 0) add("desc", "fail", "No meta description.", "Write 120–160 characters that make someone want to click.");
  else if (dl < 70) add("desc", "warn", `Description is short (${dl} characters).`, "Aim for 120–160 characters.");
  else if (dl > 160) add("desc", "warn", `Description may be cut off (${dl} characters).`, "Keep it under about 160 characters.");
  else add("desc", "pass", `Description length is good (${dl} characters).`);

  if (!kw) {
    add("kw", "warn", "No focus keyword set.", "Add the search phrase you want this page to be found for.");
  } else {
    const inTitle = occurrences(input.title, kw) > 0;
    add("kw-title", inTitle ? "pass" : "fail", inTitle ? "Focus keyword is in the title." : "Focus keyword is not in the title.", inTitle ? undefined : "Use the phrase in the title, ideally near the start.");
    const start = norm(input.title).indexOf(norm(kw));
    if (inTitle && start > 25) add("kw-title-start", "warn", "Focus keyword appears late in the title.", "Move it towards the beginning.");
    const inDesc = occurrences(input.description, kw) > 0;
    add("kw-desc", inDesc ? "pass" : "warn", inDesc ? "Focus keyword is in the description." : "Focus keyword is not in the description.", inDesc ? undefined : "Mention it naturally in the description.");
    const inHeading = occurrences(input.heading, kw) > 0;
    add("kw-h1", inHeading ? "pass" : "warn", inHeading ? "Focus keyword is in the main heading." : "Focus keyword is not in the main heading.", inHeading ? undefined : "Use it (or a close variant) in the page heading.");
    const slugWords = new Set(words(input.path.replace(/[/-]/g, " ")));
    const kwWords = words(kw);
    const inUrl = kwWords.length > 0 && kwWords.filter((w) => slugWords.has(w)).length >= Math.ceil(kwWords.length / 2);
    add("kw-url", inUrl ? "pass" : "warn", inUrl ? "URL contains the keyword." : "URL doesn't contain the keyword.", inUrl ? undefined : "For new landing pages, use the keyword in the address.");

    const total = words(input.text).length;
    const n = occurrences(input.text, kw);
    const complete = input.textIsComplete !== false;
    if (n === 0) add("kw-body", complete ? "fail" : "warn", "Focus keyword isn't used in the page text we can check.", complete ? "Use it naturally in the opening paragraph and once or twice more." : "Add it to the extra content section below.");
    else {
      const density = total ? (n * kwWords.length * 100) / total : 0;
      // Density means nothing on a few words of text, so only judge it on 100+ words of full page text.
      if (complete && total >= 100 && density > 3) add("kw-density", "fail", `Keyword is overused (${density.toFixed(1)}% of words).`, "Google treats repetition as spam. Use synonyms and write for people.");
      else add("kw-body", "pass", `Focus keyword used ${n} time${n === 1 ? "" : "s"} in the text.`);
    }
  }

  const total = words(input.text).length;
  if (input.textIsComplete === false) {
    // The page's own on-screen text (calculators, tables) isn't available to the checker.
  } else if (total < 150) add("length", "warn", `Page text is thin (${total} words).`, "Pages with useful, original detail (300+ words) tend to do better.");
  else add("length", "pass", `Page has ${total} words of text.`);

  const weight: Record<CheckStatus, number> = { pass: 1, warn: 0.5, fail: 0 };
  const scored = checks.filter((c) => c.id !== "noindex");
  const score = scored.length ? Math.round((scored.reduce((s, c) => s + weight[c.status], 0) / scored.length) * 100) : 0;
  // Keyword stuffing can get a page demoted on its own, so it caps the score.
  const stuffed = checks.some((c) => c.id === "kw-density");
  return { score: Math.min(score, input.noindex ? 40 : 100, stuffed ? 30 : 100), checks };
}
