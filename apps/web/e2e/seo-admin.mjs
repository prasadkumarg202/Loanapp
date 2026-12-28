/** Walks the admin SEO screens as an SEO manager. BASE_URL, PHONE (10 digits, an existing seo_manager). */
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = fileURLToPath(new URL("./output/", import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
page.setDefaultTimeout(60_000);
const ok = (m) => console.log("  ok  ", m);
async function axe(label) {
  await page.addScriptTag({ content: AXE });
  const v = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ["violations"] })).violations.filter((x) => x.impact === "serious" || x.impact === "critical").map((x) => `${x.id}: ${x.help} @ ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(", ")}`));
  if (v.length) throw new Error(`${label} a11y: ${v.join("; ")}`);
}
const shot = (n) => page.screenshot({ path: `${OUT}seo-${n}.png`, fullPage: true });

await page.goto(`${BASE}/login?next=%2Fadmin%2Fseo`);
await page.getByLabel("Mobile number").fill(process.env.PHONE);
await page.getByRole("button", { name: "Send code" }).click();
const code = (await page.locator("text=Your code is").locator("strong").textContent())?.trim();
await page.getByLabel("6-digit code").fill(code);
await page.getByRole("button", { name: "Verify and sign in" }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/login"));
await page.goto(`${BASE}/admin/seo`);
await page.getByRole("heading", { name: "SEO and indexing" }).waitFor();
await axe("pages"); await shot("1-pages"); ok("pages overview");

await page.goto(`${BASE}/admin/seo/edit?path=%2Fcalculators`);
await page.getByLabel("Focus keyword").fill("home loan calculators");
await page.getByLabel("Page title").fill("Home loan calculators: EMI, eligibility and more");
await page.getByLabel("Meta description").fill("Free home loan calculators for India: EMI, eligibility, balance transfer, prepayment, stamp duty and down payment, with every assumption shown.");
await axe("edit"); await shot("2-edit");
await page.getByRole("button", { name: "Save SEO for this page" }).click();
const note = page.locator("main [role=status], main [role=alert]").last();
await note.waitFor();
const msg = (await note.textContent())?.trim();
if (!msg?.startsWith("Saved")) { await shot("2b-edit-error"); throw new Error(`save said: ${msg}`); }
ok("page saved");
const html = await (await fetch(`${BASE}/calculators`)).text();
if (!html.includes("Home loan calculators: EMI, eligibility and more")) throw new Error("title not live on page");
ok("new title live on public page");

await page.goto(`${BASE}/admin/seo/keywords`);
await page.getByLabel("Keyword").fill(`plot loan in hyderabad ${Date.now() % 10000}`);
await page.getByLabel("What to do with it").selectOption("landing");
await page.getByRole("button", { name: "Add keyword" }).click();
await page.waitForURL(/\/admin\/seo\/landing\/new/);
ok("keyword → new landing page");
await page.getByLabel("Meta description").fill("Plot loans in Hyderabad explained: who qualifies, how much you can borrow, documents and how to compare lenders.");
await page.getByLabel("Opening paragraph").fill("Buying a plot in Hyderabad? A plot loan in Hyderabad works differently from a home loan.");
await page.getByLabel("Body").fill("## Who qualifies\nSalaried and self-employed buyers.\n- Plot must be within municipal limits\n- Clear title\n\nSee the [EMI calculator](/emi-calculator).");
await page.getByLabel(/Published/).check();
await axe("landing"); await shot("3-landing-new");
await page.getByRole("button", { name: "Create landing page" }).click();
await page.waitForURL(/\/admin\/seo\/landing\/[0-9a-f-]{36}/);
const slug = (await page.locator("main a[target=_blank]").first().textContent()).split("/").pop();
const res = await fetch(`${BASE}/${slug}`);
if (res.status !== 200) throw new Error(`landing /${slug} returned ${res.status}`);
ok(`landing page live at /${slug}`);
await shot("4-landing-saved");

await page.goto(`${BASE}/admin/seo/keywords`); await axe("keywords"); await shot("5-keywords"); ok("keywords");
await page.goto(`${BASE}/admin/seo/indexing`); await axe("indexing"); await shot("6-indexing"); ok("indexing");
await page.goto(`${BASE}/admin/seo/settings`); await axe("settings"); await shot("7-settings"); ok("settings");
await page.goto(`${BASE}/${slug}`); await shot("8-landing-public"); ok("public landing page");
await browser.close();
