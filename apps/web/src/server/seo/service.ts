import "server-only";
import { cache } from "react";
import { many, one, pgCode, PgCodes, withTx } from "@/server/db";
import { audit } from "../audit";
import { AppError } from "../applications/service";
import type { SessionUser } from "../auth/otp";
import { can } from "../auth/permissions";
import { RESERVED_SLUGS } from "@/content/seo-pages";
import { brand } from "@/lib/brand";
import { absoluteUrl, queueIndex, queueStatus } from "./indexing";

export { absoluteUrl };

export interface Faq {
  q: string;
  a: string;
}

export interface SeoSettings {
  site_name: string | null;
  title_template: string | null;
  default_title: string | null;
  default_description: string | null;
  default_og_image_url: string | null;
  google_verification: string | null;
  bing_verification: string | null;
  indexnow_key: string | null;
  robots_disallow: string[];
  organization_name: string | null;
  organization_logo_url: string | null;
  updated_at: string | null;
}

export interface SeoPageRow {
  path: string;
  title: string | null;
  description: string | null;
  focus_keyword: string | null;
  keywords: string[];
  canonical_url: string | null;
  og_image_url: string | null;
  noindex: boolean;
  content_heading: string | null;
  content_body: string | null;
  faqs: Faq[];
  updated_at: string;
}

export interface LandingRow {
  id: string;
  slug: string;
  focus_keyword: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  body: string;
  faqs: Faq[];
  cta_label: string | null;
  cta_href: string | null;
  published: boolean;
  updated_at: string;
}

export interface KeywordRow {
  id: string;
  keyword: string;
  target_path: string | null;
  notes: string | null;
  created_at: string;
}

export interface IndexRequestRow {
  id: number;
  url: string;
  engine: "indexnow" | "google_search_console";
  status: "submitted" | "failed" | "opened";
  http_status: number | null;
  message: string | null;
  created_at: string;
}

const EMPTY_SETTINGS: SeoSettings = {
  site_name: null, title_template: null, default_title: null, default_description: null, default_og_image_url: null,
  google_verification: null, bing_verification: null, indexnow_key: null, robots_disallow: [], organization_name: null,
  organization_logo_url: null, updated_at: null,
};

/** Public pages must keep working if the SEO tables are missing (migration not yet applied) or the DB is briefly down. */
async function soft<T>(fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (pgCode(e) !== "42P01") console.error("seo: falling back to defaults:", (e as Error).message);
    return fallback;
  }
}

// ---------------------------------------------------------------- public reads (cached per request)

export const getSeoSettings = cache(() =>
  soft(EMPTY_SETTINGS, () => withTx({}, async (tx) => (await one<SeoSettings>(tx, "select * from seo_settings where id = 1")) ?? EMPTY_SETTINGS)),
);

export const getPageSeo = cache((path: string) =>
  soft<SeoPageRow | null>(null, () => withTx({}, (tx) => one<SeoPageRow>(tx, "select * from seo_pages where path = $1", [path]))),
);

export const getPublishedLanding = cache((slug: string) =>
  soft<LandingRow | null>(null, () =>
    withTx({}, (tx) => one<LandingRow>(tx, "select * from seo_landing_pages where slug = $1 and published", [slug])),
  ),
);

export const listSitemapExtras = cache(() =>
  soft({ landings: [] as { slug: string; updated_at: string }[], pages: [] as { path: string; noindex: boolean; updated_at: string }[] }, () =>
    withTx({}, async (tx) => ({
      landings: await many<{ slug: string; updated_at: string }>(tx, "select slug, updated_at from seo_landing_pages where published order by slug"),
      pages: await many<{ path: string; noindex: boolean; updated_at: string }>(tx, "select path, noindex, updated_at from seo_pages"),
    })),
  ),
);

// ---------------------------------------------------------------- admin

function requireSeo(actor: SessionUser) {
  if (!can(actor.roles, "seo.manage")) throw new AppError("Your role can't manage SEO.", "forbidden");
}

const tx = <T>(actor: SessionUser, fn: Parameters<typeof withTx<T>>[1]) => {
  requireSeo(actor);
  return withTx<T>({ userId: actor.id }, fn);
};

export async function adminSeoOverview(actor: SessionUser) {
  return tx(actor, async (t) => ({
    settings: (await one<SeoSettings>(t, "select * from seo_settings where id = 1")) ?? EMPTY_SETTINGS,
    pages: await many<SeoPageRow>(t, "select * from seo_pages order by path"),
    landings: await many<LandingRow>(t, "select * from seo_landing_pages order by updated_at desc"),
    keywords: await many<KeywordRow>(t, "select * from seo_keywords order by lower(keyword)"),
    requests: await many<IndexRequestRow>(t, "select id, url, engine, status, http_status, message, created_at from seo_index_requests order by created_at desc limit 30"),
    queue: await queueStatus(t),
  }));
}

export async function adminGetPage(actor: SessionUser, path: string) {
  return tx(actor, (t) => one<SeoPageRow>(t, "select * from seo_pages where path = $1", [path]));
}

export async function adminGetLanding(actor: SessionUser, id: string) {
  return tx(actor, (t) => one<LandingRow>(t, "select * from seo_landing_pages where id = $1", [id]));
}

export interface SettingsInput {
  siteName: string | null;
  titleTemplate: string | null;
  defaultTitle: string | null;
  defaultDescription: string | null;
  defaultOgImageUrl: string | null;
  googleVerification: string | null;
  bingVerification: string | null;
  robotsDisallow: string[];
  organizationName: string | null;
  organizationLogoUrl: string | null;
}

export async function saveSettings(actor: SessionUser, s: SettingsInput) {
  await tx(actor, async (t) => {
    await t.query(
      `update seo_settings set site_name = $1, title_template = $2, default_title = $3, default_description = $4,
         default_og_image_url = $5, google_verification = $6, bing_verification = $7, robots_disallow = $8,
         organization_name = $9, organization_logo_url = $10, updated_by = $11 where id = 1`,
      [s.siteName, s.titleTemplate, s.defaultTitle, s.defaultDescription, s.defaultOgImageUrl, s.googleVerification,
        s.bingVerification, s.robotsDisallow, s.organizationName, s.organizationLogoUrl, actor.id],
    );
    await audit(t, { actorUserId: actor.id, actorRoles: actor.roles, action: "seo.settings_updated", entityType: "seo_settings", entityId: "1" });
  });
}

export interface PageInput {
  path: string;
  title: string | null;
  description: string | null;
  focusKeyword: string | null;
  keywords: string[];
  canonicalUrl: string | null;
  ogImageUrl: string | null;
  noindex: boolean;
  contentHeading: string | null;
  contentBody: string | null;
  faqs: Faq[];
}

export async function savePage(actor: SessionUser, p: PageInput) {
  await tx(actor, async (t) => {
    await t.query(
      `insert into seo_pages (path, title, description, focus_keyword, keywords, canonical_url, og_image_url, noindex,
          content_heading, content_body, faqs, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       on conflict (path) do update set title = excluded.title, description = excluded.description,
         focus_keyword = excluded.focus_keyword, keywords = excluded.keywords, canonical_url = excluded.canonical_url,
         og_image_url = excluded.og_image_url, noindex = excluded.noindex, content_heading = excluded.content_heading,
         content_body = excluded.content_body, faqs = excluded.faqs, updated_by = excluded.updated_by`,
      [p.path, p.title, p.description, p.focusKeyword, p.keywords, p.canonicalUrl, p.ogImageUrl, p.noindex,
        p.contentHeading, p.contentBody, JSON.stringify(p.faqs), actor.id],
    );
    await audit(t, { actorUserId: actor.id, actorRoles: actor.roles, action: "seo.page_updated", entityType: "seo_page", entityId: p.path, metadata: { noindex: p.noindex } });
    await queueIndex(t, [p.path], "updated");
  });
}

export async function resetPage(actor: SessionUser, path: string) {
  await tx(actor, async (t) => {
    await t.query("delete from seo_pages where path = $1", [path]);
    await queueIndex(t, [path], "updated");
    await audit(t, { actorUserId: actor.id, actorRoles: actor.roles, action: "seo.page_reset", entityType: "seo_page", entityId: path });
  });
}

export interface LandingInput {
  slug: string;
  focusKeyword: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  body: string;
  faqs: Faq[];
  ctaLabel: string | null;
  ctaHref: string | null;
  published: boolean;
}

export function slugify(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/[^a-z0-9\s-]/g, "").trim().replace(/[\s-]+/g, "-").slice(0, 80).replace(/-+$/, "");
}

function checkSlug(slug: string) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length < 3) throw new AppError("The address must be 3–80 lowercase letters, numbers and hyphens.", "validation");
  if (RESERVED_SLUGS.has(slug)) throw new AppError(`/${slug} is already used by the site. Choose another address.`, "validation");
}

export async function saveLanding(actor: SessionUser, id: string | null, l: LandingInput): Promise<string> {
  checkSlug(l.slug);
  try {
    return await tx(actor, async (t) => {
      const before = id ? await one<{ slug: string; published: boolean }>(t, "select slug, published from seo_landing_pages where id = $1", [id]) : null;
      const params = [l.slug, l.focusKeyword, l.title, l.description, l.heading, l.intro, l.body, JSON.stringify(l.faqs), l.ctaLabel, l.ctaHref, l.published, actor.id];
      const row = id
        ? await one<{ id: string }>(
            t,
            `update seo_landing_pages set slug=$1, focus_keyword=$2, title=$3, description=$4, heading=$5, intro=$6, body=$7, faqs=$8,
               cta_label=$9, cta_href=$10, published=$11, updated_by=$12 where id = $13 returning id`,
            [...params, id],
          )
        : await one<{ id: string }>(
            t,
            `insert into seo_landing_pages (slug, focus_keyword, title, description, heading, intro, body, faqs, cta_label, cta_href, published, created_by, updated_by)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12) returning id`,
            params,
          );
      if (!row) throw new AppError("Landing page not found.", "not_found");
      await t.query(
        `insert into seo_keywords (keyword, target_path, created_by) values ($1, $2, $3)
         on conflict (lower(keyword)) do update set target_path = excluded.target_path`,
        [l.focusKeyword, `/${l.slug}`, actor.id],
      );
      if (l.published) await queueIndex(t, [`/${l.slug}`], before?.published ? "updated" : "added");
      if (before?.published && (!l.published || before.slug !== l.slug)) await queueIndex(t, [`/${before.slug}`], "removed");
      await audit(t, { actorUserId: actor.id, actorRoles: actor.roles, action: id ? "seo.landing_updated" : "seo.landing_created", entityType: "seo_landing_page", entityId: row.id, metadata: { slug: l.slug, published: l.published } });
      return row.id;
    });
  } catch (e) {
    if (pgCode(e) === PgCodes.uniqueViolation) throw new AppError(`Another landing page already uses /${l.slug}.`, "duplicate");
    throw e;
  }
}

export async function deleteLanding(actor: SessionUser, id: string) {
  await tx(actor, async (t) => {
    const row = await one<{ slug: string; published: boolean }>(t, "delete from seo_landing_pages where id = $1 returning slug, published", [id]);
    if (row?.published) await queueIndex(t, [`/${row.slug}`], "removed");
    if (row) await t.query("update seo_keywords set target_path = null where target_path = $1", [`/${row.slug}`]);
    await audit(t, { actorUserId: actor.id, actorRoles: actor.roles, action: "seo.landing_deleted", entityType: "seo_landing_page", entityId: id });
  });
}

export async function addKeyword(actor: SessionUser, keyword: string, targetPath: string | null, notes: string | null) {
  try {
    await tx(actor, async (t) => {
      await t.query("insert into seo_keywords (keyword, target_path, notes, created_by) values ($1,$2,$3,$4)", [keyword, targetPath, notes, actor.id]);
      if (targetPath) {
        // Add the phrase to that page's keyword list so it appears in the page's metadata too.
        await t.query(
          `insert into seo_pages (path, keywords, updated_by) values ($1, array[$2]::text[], $3)
           on conflict (path) do update set keywords = (select array(select distinct unnest(seo_pages.keywords || array[$2]::text[]))),
             updated_by = excluded.updated_by`,
          [targetPath, keyword, actor.id],
        );
      }
      await audit(t, { actorUserId: actor.id, actorRoles: actor.roles, action: "seo.keyword_added", entityType: "seo_keyword", entityId: keyword, metadata: { targetPath } });
    });
  } catch (e) {
    if (pgCode(e) === PgCodes.uniqueViolation) throw new AppError(`"${keyword}" is already in the list.`, "duplicate");
    throw e;
  }
}

export async function assignKeyword(actor: SessionUser, id: string, targetPath: string | null) {
  await tx(actor, async (t) => {
    const k = await one<{ keyword: string }>(t, "update seo_keywords set target_path = $2 where id = $1 returning keyword", [id, targetPath]);
    if (k && targetPath) {
      await t.query(
        `insert into seo_pages (path, keywords, updated_by) values ($1, array[$2]::text[], $3)
         on conflict (path) do update set keywords = (select array(select distinct unnest(seo_pages.keywords || array[$2]::text[]))),
           updated_by = excluded.updated_by`,
        [targetPath, k.keyword, actor.id],
      );
    }
    await audit(t, { actorUserId: actor.id, actorRoles: actor.roles, action: "seo.keyword_assigned", entityType: "seo_keyword", entityId: id, metadata: { targetPath } });
  });
}

export async function deleteKeyword(actor: SessionUser, id: string) {
  await tx(actor, async (t) => {
    await t.query("delete from seo_keywords where id = $1", [id]);
    await audit(t, { actorUserId: actor.id, actorRoles: actor.roles, action: "seo.keyword_deleted", entityType: "seo_keyword", entityId: id });
  });
}

// ---------------------------------------------------------------- indexing

/** Google Search Console's URL Inspection page for this URL, where "Request indexing" lives. */
export function searchConsoleInspectUrl(url: string): string {
  const property = brand.siteUrl.endsWith("/") ? brand.siteUrl : `${brand.siteUrl}/`;
  return `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(property)}&id=${encodeURIComponent(url)}`;
}

async function logRequest(actor: SessionUser, url: string, engine: IndexRequestRow["engine"], status: IndexRequestRow["status"], httpStatus: number | null, message: string | null) {
  await tx(actor, (t) =>
    t.query("insert into seo_index_requests (url, engine, status, http_status, message, requested_by) values ($1,$2,$3,$4,$5,$6)", [url, engine, status, httpStatus, message, actor.id]),
  );
}

export async function logSearchConsoleOpen(actor: SessionUser, url: string) {
  requireSeo(actor);
  await logRequest(actor, url, "google_search_console", "opened", null, "Opened URL Inspection in Search Console");
}

/** Public value served at /indexnow-key.txt. */
export const getIndexNowKey = () => getSeoSettings().then((s) => s.indexnow_key);
