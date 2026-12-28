import { describe, expect, it } from "vitest";
import { many, one, withTx } from "@loanapp/db";
import { analyzeSeo } from "@/lib/seo-score";
import { AppError } from "@/server/applications/service";
import type { SessionUser } from "@/server/auth/otp";
import { seoMetadata } from "@/server/seo/metadata";
import {
  addKeyword,
  adminSeoOverview,
  getPageSeo,
  getPublishedLanding,
  saveLanding,
  savePage,
  saveSettings,
  slugify,
} from "@/server/seo/service";
import { signUp, staff } from "./helpers";

const asUser = (a: { id: string; roles: string[]; phone: string }): SessionUser => ({
  ...a, fullName: null, email: null, preferredLanguage: "en", sessionId: "test",
});

const page = (path: string, extra: Partial<Parameters<typeof savePage>[1]> = {}) => ({
  path, title: null, description: null, focusKeyword: null, keywords: [], canonicalUrl: null, ogImageUrl: null,
  noindex: false, contentHeading: null, contentBody: null, faqs: [], ...extra,
});

const landing = (slug: string, published: boolean) => ({
  slug, focusKeyword: `test keyword ${slug}`, title: `Test landing ${slug}`, description: "A test landing page description that is long enough.",
  heading: `Test heading ${slug}`, intro: "Intro", body: "## Section\nBody text", faqs: [{ q: "Question?", a: "Answer." }],
  ctaLabel: null, ctaHref: null, published,
});

const uniq = () => Math.random().toString(36).slice(2, 8);

describe("SEO engine", () => {
  it("anonymous visitors can read SEO data but never change it", async () => {
    const settings = await withTx({}, (tx) => many(tx, "select * from seo_settings"));
    expect(settings).toHaveLength(1);
    const upd = await withTx({}, (tx) => tx.query("update seo_settings set site_name = 'x' where id = 1"));
    expect(upd.rowCount).toBe(0);
    await expect(withTx({}, (tx) => tx.query("insert into seo_pages (path, title) values ('/emi-calculator', 'hacked')"))).rejects.toMatchObject({ code: "42501" });
    await expect(withTx({}, (tx) => tx.query("select * from seo_keywords"))).resolves.toMatchObject({ rowCount: 0 });
  });

  it("only super admins and SEO managers can edit; other staff and customers are refused", async () => {
    const support = asUser(await staff("support_agent"));
    const customer = asUser(await signUp());
    await expect(savePage(support, page("/emi-calculator", { title: "Nope" }))).rejects.toBeInstanceOf(AppError);
    await expect(savePage(customer, page("/emi-calculator", { title: "Nope" }))).rejects.toBeInstanceOf(AppError);
    // Even bypassing the app check, the database refuses.
    await expect(
      withTx({ userId: support.id }, (tx) => tx.query("insert into seo_pages (path, title) values ('/emi-calculator', 'x')")),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("an SEO manager's page overrides become the page metadata, including noindex", async () => {
    const seo = asUser(await staff("seo_manager"));
    await savePage(seo, page("/planners", { title: "Down payment planner for home buyers", description: "Plan it.", focusKeyword: "down payment planner", keywords: ["stamp duty"], noindex: true }));
    const row = await getPageSeo("/planners");
    expect(row?.title).toBe("Down payment planner for home buyers");
    const meta = await seoMetadata("/planners");
    expect(meta.title).toBe("Down payment planner for home buyers");
    expect(meta.keywords).toEqual(["down payment planner", "stamp duty"]);
    expect(meta.robots).toMatchObject({ index: false });
    // Built-in defaults apply where nothing is set.
    const untouched = await seoMetadata("/balance-transfer-calculator");
    expect(untouched.title).toBe("Home loan balance transfer calculator");
    await savePage(seo, page("/planners"));
  });

  it("landing pages: drafts stay hidden, reserved addresses are refused, the keyword is tracked", async () => {
    const seo = asUser(await staff("seo_manager"));
    const slug = `plot-loan-test-${uniq()}`;
    const id = await saveLanding(seo, null, landing(slug, false));
    expect(await getPublishedLanding(slug)).toBeNull();
    await saveLanding(seo, id, landing(slug, true));
    expect((await getPublishedLanding(slug))?.heading).toBe(`Test heading ${slug}`);
    const kw = await withTx({ userId: seo.id }, (tx) => one<{ target_path: string }>(tx, "select target_path from seo_keywords where lower(keyword) = lower($1)", [`test keyword ${slug}`]));
    expect(kw?.target_path).toBe(`/${slug}`);
    await expect(saveLanding(seo, null, landing("emi-calculator", true))).rejects.toThrow(/already used/);
    await expect(saveLanding(seo, null, landing("admin", true))).rejects.toThrow(/already used/);
    await expect(saveLanding(seo, null, landing(slug, true))).rejects.toThrow(/already uses/);
  });

  it("attaching a keyword to a page adds it to that page's keywords", async () => {
    const seo = asUser(await staff("seo_manager"));
    const kw = `home loan emi ${uniq()}`;
    await addKeyword(seo, kw, "/emi-calculator", null);
    expect((await getPageSeo("/emi-calculator"))?.keywords).toContain(kw);
    await expect(addKeyword(seo, kw.toUpperCase(), null, null)).rejects.toThrow(/already in the list/);
    const { keywords } = await adminSeoOverview(seo);
    expect(keywords.some((k) => k.keyword === kw)).toBe(true);
  });

  it("settings validate verification codes and title patterns in the database too", async () => {
    const seo = asUser(await staff("seo_manager"));
    const base = { siteName: null, titleTemplate: null, defaultTitle: null, defaultDescription: null, defaultOgImageUrl: null, googleVerification: null, bingVerification: null, robotsDisallow: [], organizationName: null, organizationLogoUrl: null };
    await expect(saveSettings(seo, { ...base, titleTemplate: "no placeholder" })).rejects.toMatchObject({ code: "23514" });
    await expect(saveSettings(seo, { ...base, googleVerification: "<script>" })).rejects.toMatchObject({ code: "23514" });
    await saveSettings(seo, { ...base, googleVerification: "abcDEF123_-xyz" });
    await saveSettings(seo, base);
  });

  it("the SEO checker rewards good basics and flags keyword stuffing", () => {
    const good = analyzeSeo({
      path: "/home-loan-emi-calculator",
      title: "Home loan EMI calculator — see your monthly payment",
      description: "Use our home loan EMI calculator to see your monthly instalment, total interest and repayment schedule for any amount, rate and tenure.",
      focusKeyword: "home loan emi calculator",
      heading: "Home loan EMI calculator",
      text: "Our home loan EMI calculator shows your monthly payment. " + "Useful detail about rates, tenure and fees. ".repeat(40),
    });
    expect(good.score).toBeGreaterThanOrEqual(90);
    const stuffed = analyzeSeo({ path: "/x", title: "emi", description: "", focusKeyword: "emi", heading: "", text: "emi ".repeat(200) });
    expect(stuffed.checks.find((c) => c.id === "kw-density")?.status).toBe("fail");
    expect(stuffed.score).toBeLessThan(50);
    expect(slugify("Home Loan for Self-Employed in Hyderabad!")).toBe("home-loan-for-self-employed-in-hyderabad");
  });
});

describe("SEO checker on short text", () => {
  it("doesn't call one mention in a short summary 'keyword stuffing'", () => {
    const r = analyzeSeo({ path: "/calculators", title: "Home loan calculators: EMI, eligibility and more", description: "Free home loan calculators for India: EMI, eligibility, balance transfer, prepayment, stamp duty and down payment, with every assumption shown.", focusKeyword: "home loan calculators", heading: "Home loan calculators", text: "Home loan calculators.", textIsComplete: false });
    expect(r.checks.find((c) => c.id === "kw-density")).toBeUndefined();
    expect(r.checks.find((c) => c.id === "length")).toBeUndefined();
    expect(r.score).toBeGreaterThanOrEqual(85);
    const shortLanding = analyzeSeo({ path: "/plot-loan", title: "Plot loan guide for first-time buyers in India", description: "x".repeat(130), focusKeyword: "plot loan", heading: "Plot loan", text: "Plot loan. A short intro." });
    expect(shortLanding.checks.find((c) => c.id === "kw-density")).toBeUndefined();
  });
});
