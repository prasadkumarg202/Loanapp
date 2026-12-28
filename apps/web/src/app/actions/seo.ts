"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppError } from "@/server/applications/service";
import { requireStaff } from "@/server/auth/session";
import { withTx } from "@/server/db";
import { describeResult, processIndexQueue, queueAllPages, queueIndex } from "@/server/seo/indexing";
import {
  absoluteUrl,
  addKeyword,
  assignKeyword,
  deleteKeyword,
  deleteLanding,
  logSearchConsoleOpen,
  resetPage,
  saveLanding,
  savePage,
  saveSettings,
  searchConsoleInspectUrl,
  slugify,
  type Faq,
} from "@/server/seo/service";

export type SeoState = { ok?: boolean; message?: string; redirectTo?: string };

const SEO_ROLES = ["super_admin", "seo_manager"] as const;

async function run(paths: string[], fn: (actor: Awaited<ReturnType<typeof requireStaff>>) => Promise<string | void>): Promise<SeoState> {
  const actor = await requireStaff([...SEO_ROLES]);
  try {
    const msg = await fn(actor);
    for (const p of paths) revalidatePath(p);
    return { ok: true, message: msg || "Saved. Changes are live." };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, message: e.message };
    if (e instanceof z.ZodError) return { ok: false, message: e.issues.map((i) => `${i.path.join(".") || "value"}: ${i.message}`).join("; ") };
    const code = (e as { code?: string }).code;
    if (code === "42501") return { ok: false, message: "Your role can't change SEO settings." };
    if (code === "23514") return { ok: false, message: "One of the values isn't allowed (check lengths and that links start with https://)." };
    throw e;
  }
}

const opt = (max: number) =>
  z.string().trim().max(max).transform((v) => (v.length ? v : null));
const httpsUrl = z.string().trim().transform((v) => (v.length ? v : null)).refine((v) => v === null || /^https:\/\/\S+$/.test(v), "must start with https://");
const verification = z
  .string()
  .trim()
  .transform((v) => {
    // Accept either the bare code or the whole <meta ... content="..."> tag pasted from Google/Bing.
    const m = v.match(/content=["']([^"']+)["']/);
    const code = (m?.[1] ?? v).trim();
    return code.length ? code : null;
  })
  .refine((v) => v === null || /^[A-Za-z0-9_-]{10,100}$/.test(v), "doesn't look like a verification code");
const list = (s: FormDataEntryValue | null) =>
  String(s ?? "")
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

/** FAQs are typed as blocks: first line the question, following lines the answer, blank line between FAQs. */
function parseFaqs(raw: FormDataEntryValue | null): Faq[] {
  const faqs = String(raw ?? "")
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const [q = "", ...rest] = block.split("\n");
      return { q: q.replace(/^Q[:.]\s*/i, "").trim(), a: rest.join(" ").replace(/^A[:.]\s*/i, "").trim() };
    });
  if (faqs.length > 30) throw new AppError("Up to 30 FAQs per page.", "validation");
  for (const f of faqs) {
    if (!f.a) throw new AppError(`The FAQ "${f.q.slice(0, 60)}" has no answer. Put the answer on the line below the question.`, "validation");
    if (f.q.length > 300 || f.a.length > 2000) throw new AppError("Each question must be under 300 characters and each answer under 2,000.", "validation");
  }
  return faqs;
}

const knownPath = (path: string) => {
  if (!/^\/[a-z0-9/_-]*$/.test(path) || path.length > 200) throw new AppError("Invalid page address.", "validation");
  return path;
};

export async function savePageAction(path: string, _: SeoState, f: FormData): Promise<SeoState> {
  return run(["/admin/seo", path, "/sitemap.xml"], async (a) => {
    knownPath(path);
    const v = z
      .object({ title: opt(120), description: opt(320), focusKeyword: opt(100), canonicalUrl: z.string().trim(), ogImageUrl: httpsUrl, contentHeading: opt(120), contentBody: opt(20000) })
      .parse(Object.fromEntries(f));
    const canonical = v.canonicalUrl || null;
    if (canonical && !/^(https:\/\/\S+|\/[a-z0-9/_-]*)$/.test(canonical)) throw new AppError("Canonical URL must be a path like /emi-calculator or a full https:// address.", "validation");
    const keywords = list(f.get("keywords")).slice(0, 30);
    if (keywords.some((k) => k.length > 100)) throw new AppError("Each keyword must be under 100 characters.", "validation");
    await savePage(a, {
      path,
      title: v.title,
      description: v.description,
      focusKeyword: v.focusKeyword,
      keywords,
      canonicalUrl: canonical,
      ogImageUrl: v.ogImageUrl,
      noindex: f.get("noindex") === "on",
      contentHeading: v.contentHeading,
      contentBody: v.contentBody,
      faqs: parseFaqs(f.get("faqs")),
    });
  });
}

export async function resetPageAction(path: string) {
  await run(["/admin/seo", path], (a) => resetPage(a, knownPath(path)));
  redirect(`/admin/seo/edit?path=${encodeURIComponent(path)}&reset=1`);
}

const landingSchema = z.object({
  focusKeyword: z.string().trim().min(2, "add the search keyword").max(100),
  slug: z.string().trim().max(80),
  title: z.string().trim().min(5, "title is too short").max(120),
  description: z.string().trim().min(20, "description is too short (20+ characters)").max(320),
  heading: z.string().trim().min(5, "heading is too short").max(120),
  intro: z.string().trim().max(2000),
  body: z.string().trim().max(30000),
  ctaLabel: opt(40),
  ctaHref: z.string().trim().transform((v) => (v.length ? v : null)).refine((v) => v === null || /^\/[a-z0-9/_?=&-]*$/.test(v), "button link must be a path on this site, like /apply"),
});

export async function saveLandingAction(id: string | null, _: SeoState, f: FormData): Promise<SeoState> {
  let newId: string | null = null;
  const state = await run(["/admin/seo", "/admin/seo/landing", "/sitemap.xml"], async (a) => {
    const v = landingSchema.parse(Object.fromEntries(f));
    const slug = slugify(v.slug || v.focusKeyword);
    const savedId = await saveLanding(a, id, { ...v, slug, faqs: parseFaqs(f.get("faqs")), published: f.get("published") === "on" });
    revalidatePath(`/${slug}`);
    if (!id) newId = savedId;
    return f.get("published") === "on" ? `Saved and live at /${slug}.` : "Saved as a draft (not visible to visitors yet).";
  });
  if (state.ok && newId) redirect(`/admin/seo/landing/${newId}?created=1`);
  return state;
}

export async function deleteLandingAction(id: string) {
  await run(["/admin/seo", "/admin/seo/landing", "/sitemap.xml"], (a) => deleteLanding(a, z.string().uuid().parse(id)));
  redirect("/admin/seo/landing?deleted=1");
}

export async function addKeywordAction(_: SeoState, f: FormData): Promise<SeoState> {
  const intent = String(f.get("intent") ?? "assign");
  const keyword = String(f.get("keyword") ?? "").trim().replace(/\s+/g, " ");
  if (intent === "landing") {
    await requireStaff([...SEO_ROLES]);
    if (keyword.length < 2 || keyword.length > 100) return { ok: false, message: "Enter a keyword of 2–100 characters." };
    redirect(`/admin/seo/landing/new?keyword=${encodeURIComponent(keyword)}`);
  }
  return run(["/admin/seo/keywords", "/admin/seo"], async (a) => {
    if (keyword.length < 2 || keyword.length > 100) throw new AppError("Enter a keyword of 2–100 characters.", "validation");
    const target = String(f.get("target") ?? "").trim();
    const targetPath = target ? knownPath(target) : null;
    if (targetPath) revalidatePath(targetPath);
    await addKeyword(a, keyword, targetPath, opt(500).parse(String(f.get("notes") ?? "")));
    return targetPath ? `Added and attached to ${targetPath}. Open that page's SEO to use it in the title and description.` : "Added to the keyword list.";
  });
}

export async function assignKeywordAction(id: string, _: SeoState, f: FormData): Promise<SeoState> {
  return run(["/admin/seo/keywords", "/admin/seo"], async (a) => {
    const target = String(f.get("target") ?? "").trim();
    const targetPath = target ? knownPath(target) : null;
    if (targetPath) revalidatePath(targetPath);
    await assignKeyword(a, z.string().uuid().parse(id), targetPath);
    return targetPath ? `Attached to ${targetPath}.` : "Unassigned.";
  });
}

export async function deleteKeywordAction(id: string) {
  await run(["/admin/seo/keywords"], (a) => deleteKeyword(a, z.string().uuid().parse(id)));
}

export async function saveSettingsAction(_: SeoState, f: FormData): Promise<SeoState> {
  return run(["/admin/seo/settings", "/", "/robots.txt"], async (a) => {
    const v = z
      .object({
        siteName: opt(60),
        titleTemplate: z.string().trim().max(80).transform((x) => (x.length ? x : null)).refine((x) => x === null || x.includes("%s"), "title pattern must contain %s where the page title goes"),
        defaultTitle: opt(120),
        defaultDescription: opt(320),
        defaultOgImageUrl: httpsUrl,
        googleVerification: verification,
        bingVerification: verification,
        organizationName: opt(120),
        organizationLogoUrl: httpsUrl,
      })
      .parse(Object.fromEntries(f));
    const robotsDisallow = list(f.get("robotsDisallow")).slice(0, 50);
    if (robotsDisallow.some((p) => !/^\/[A-Za-z0-9/_*?=&.-]*$/.test(p))) throw new AppError("Each blocked path must start with / (for example /old-offers).", "validation");
    await saveSettings(a, { ...v, robotsDisallow });
  });
}

export async function indexNowAction(_: SeoState, f: FormData): Promise<SeoState> {
  const actor = await requireStaff([...SEO_ROLES]);
  const scope = String(f.get("scope") ?? "one");
  let queued: { queued: number; skippedRecent: number } | undefined;
  if (scope === "all") {
    queued = await withTx({ userId: actor.id }, (tx) => queueAllPages(tx));
  } else {
    const path = String(f.get("path") ?? "");
    try {
      knownPath(path);
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
    await withTx({ userId: actor.id }, (tx) => queueIndex(tx, [path], "resubmit"));
  }
  const result = await processIndexQueue();
  revalidatePath("/admin/seo/indexing");
  return describeResult(result, queued);
}

export async function searchConsoleAction(path: string): Promise<void> {
  const actor = await requireStaff([...SEO_ROLES]);
  knownPath(path);
  const url = absoluteUrl(path);
  await logSearchConsoleOpen(actor, url);
  redirect(searchConsoleInspectUrl(url));
}
