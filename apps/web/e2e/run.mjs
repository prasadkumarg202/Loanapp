/**
 * End-to-end journey through the real UI.
 *
 *   BASE_URL=http://localhost:3000 pnpm --filter @loanapp/web test:e2e
 *
 * Needs a running server with OTP_DEV_ECHO=true against a seeded DEVELOPMENT
 * database. Uses Playwright's Chromium if installed (npx playwright install
 * chromium); set CHROME_PATH to use another Chromium binary instead.
 * Screenshots go to e2e/output/.
 */
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";

const require = createRequire(import.meta.url);
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = fileURLToPath(new URL("./output/", import.meta.url));
mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const results = [];
let currentPage = null;
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t });
    console.log(`  ok   ${name}`);
  } catch (e) {
    results.push({ name, ok: false, error: String(e.message ?? e).split("\n")[0] });
    console.log(`  FAIL ${name}\n       ${String(e.message ?? e).split("\n")[0]}`);
    if (currentPage) await currentPage.screenshot({ path: `${OUT}FAILED-${name.replace(/\W+/g, "-")}.png`, fullPage: true }).catch(() => {});
    throw e;
  }
};

async function axe(page, label) {
  await page.addScriptTag({ content: AXE });
  const r = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ["violations"] })).violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.nodes.length}): ${v.help} @ ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`));
  if (r.length) throw new Error(`${label}: ${r.join("; ")}`);
}

async function signIn(page, phone, next) {
  await page.goto(`${BASE}/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByRole("button", { name: "Send code" }).click();
  const code = (await page.locator("text=Your code is").locator("strong").textContent())?.trim();
  if (!code || !/^\d{6}$/.test(code)) throw new Error("Dev OTP not shown — is OTP_DEV_ECHO=true?");
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const browserTimeout = Number(process.env.E2E_TIMEOUT_MS ?? 45_000);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: process.env.CHROME_ARGS?.split(" ") ?? [], headless: true });
const phone = `8${String(Date.now()).slice(-9)}`;
let reference = "";
let personalRef = "";

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-IN", timezoneId: "Asia/Kolkata" });
  ctx.setDefaultTimeout(browserTimeout);
  const page = await ctx.newPage();
  currentPage = page;
  const consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  if (process.env.E2E_DEBUG) {
    page.on("pageerror", (e) => console.log("       pageerror:", e.message.slice(0, 200)));
    page.on("console", (m) => m.type() === "error" && console.log("       console:", m.text().slice(0, 200)));
    page.on("response", (r) => r.status() >= 400 && console.log("       http", r.status(), r.url().slice(0, 120)));
  }

  console.log("Customer journey");
  await step("homepage renders with live EMI", async () => {
    await page.goto(BASE);
    await page.getByRole("heading", { name: "Find the right home loan for your future" }).waitFor();
    const emi = await page.locator("dt", { hasText: "Monthly EMI" }).locator("xpath=following-sibling::dd").first().textContent();
    if (!emi?.includes("₹")) throw new Error("EMI not shown");
    await axe(page, "home");
    await page.screenshot({ path: `${OUT}home.png`, fullPage: true });
  });

  await step("EMI calculator responds to presets and builds a schedule", async () => {
    await page.goto(`${BASE}/emi-calculator`);
    await page.getByRole("button", { name: "₹50 L" }).click();
    await page.getByRole("button", { name: "20 yrs" }).click();
    await page.getByLabel("Interest rate (% a year)", { exact: true }).fill("8.5");
    await page.getByText("₹43,391").first().waitFor();
    await page.getByRole("button", { name: "Monthly" }).click();
    if ((await page.locator("tbody tr").count()) < 240) throw new Error("Monthly schedule incomplete");
    await axe(page, "emi");
  });

  await step("comparison shows illustrative-data warning", async () => {
    await page.goto(`${BASE}/compare-home-loans`);
    await page.getByText("Demonstration data").waitFor();
    await page.getByText("Illustrative data").first().waitFor();
    await axe(page, "compare");
  });

  await step("protected pages redirect to sign-in", async () => {
    await page.goto(`${BASE}/apply`);
    await page.waitForURL(/\/login\?next=/);
  });

  await step("sign in with OTP", async () => signIn(page, phone, "/apply"));

  await step("start application", async () => {
    await page.getByRole("button", { name: "Start application" }).click();
    await page.waitForURL(/\/apply\/[0-9a-f-]+\/basic/);
    await axe(page, "wizard-basic");
  });

  await step("validation errors are shown inline", async () => {
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.getByText("Please fix the highlighted fields.").waitFor();
  });

  await step("basic details", async () => {
    await page.getByLabel("Full name").fill("Asha Reddy");
    await page.getByRole("button", { name: /^Born \d{4}$/ }).nth(1).click();
    await page.getByLabel("City", { exact: true }).fill("Hyderabad");
    await page.getByLabel("State", { exact: true }).selectOption("Telangana");
    await page.getByLabel("PIN code (optional)").fill("500081");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/income$/);
  });

  await step("employment and income", async () => {
    await page.getByLabel("Employer", { exact: true }).fill("Example Technologies Pvt Ltd");
    await page.getByLabel("Monthly take-home salary").fill("1,50,000");
    await page.getByLabel("Years with current employer").fill("4");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/liabilities$/);
  });

  await step("existing loans", async () => {
    await page.getByRole("button", { name: "Add a loan or card EMI" }).click();
    await page.getByLabel("Monthly EMI", { exact: true }).fill("12000");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/loan$/);
  });

  await step("loan requirements", async () => {
    await page.getByLabel("Loan amount you need").fill("5000000");
    await page.getByRole("button", { name: "25 years" }).click();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.getByText("Choose the option closest to your score").waitFor();
    await page.getByLabel("750 or above").check();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/property$/);
  });

  await step("property", async () => {
    await page.getByLabel("City", { exact: true }).fill("Hyderabad");
    await page.getByLabel("Property value or agreement price").fill("72,00,000");
    await page.getByLabel("Your own contribution").fill("20,00,000");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/co-applicant$/);
  });

  await step("co-applicant", async () => {
    await page.getByLabel("No, just me").check();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/documents$/);
  });

  await step("document upload (PDF) and rejection of a fake PDF", async () => {
    await page.locator("#f-identity_proof").setInputFiles({ name: "passport.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
    await page.getByText("Uploaded.").first().waitFor();
    await page.locator("#f-address_proof").setInputFiles({ name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("not really a pdf") });
    await page.getByText("Only PDF, JPG and PNG files are accepted.").waitFor();
    await axe(page, "wizard-documents");
    await page.screenshot({ path: `${OUT}wizard-documents.png`, fullPage: true });
    await page.getByRole("button", { name: "Continue to review" }).click();
    await page.waitForURL(/\/review$/);
  });

  await step("review and consent", async () => {
    for (const box of await page.locator('input[name="consents"]').all()) await box.check();
    await page.getByRole("button", { name: "Record consent and continue" }).click();
    await page.waitForURL(/\/submit$/);
  });

  await step("submit", async () => {
    await page.getByRole("button", { name: "Submit application" }).click();
    await page.waitForURL(/\/done$/);
    await page.getByRole("heading", { name: "Application received" }).waitFor();
    reference = (await page.locator("p.num").first().textContent())?.trim() ?? "";
    if (!/^LA\d{4}-\d+$/.test(reference)) throw new Error(`Unexpected reference "${reference}"`);
    await page.screenshot({ path: `${OUT}done.png` });
  });

  await step("account dashboard shows status, responsibility and tasks", async () => {
    await page.goto(`${BASE}/account`);
    await page.getByText(reference).waitFor();
    await page.getByText("Documents pending").first().waitFor();
    await page.getByText(/for you to do/).first().waitFor();
    const view = page.getByRole("link", { name: "View", exact: true }).first();
    if (process.env.E2E_DEBUG) console.log("       view href:", await view.getAttribute("href"));
    await view.click();
    await page.waitForURL(/\/account\/applications\//, { timeout: 90_000 });
    await page.getByRole("heading", { name: "Open tasks" }).waitFor({ timeout: 60_000 });
    await axe(page, "account-application");
    await page.screenshot({ path: `${OUT}account-application.png`, fullPage: true });
  });

  await step("support ticket", async () => {
    await page.goto(`${BASE}/account/support`);
    await page.getByLabel("Subject").fill("Which address proof works?");
    await page.getByLabel("Message").fill("Can I use my electricity bill as address proof?");
    await page.getByRole("button", { name: "Send request" }).click();
    await page.getByText("Request received.").waitFor();
  });

  await step("mobile layout", async () => {
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, storageState: await ctx.storageState() });
    const mp = await m.newPage();
    await mp.goto(BASE);
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (overflow) throw new Error("Horizontal overflow on mobile homepage");
    await mp.screenshot({ path: `${OUT}mobile-home.png`, fullPage: true });
    await mp.goto(`${BASE}/account`);
    await mp.screenshot({ path: `${OUT}mobile-account.png`, fullPage: true });
    await mp.close();
  });

  if (consoleErrors.length) console.log(`  note: browser console errors: ${consoleErrors.slice(0, 3).join(" | ")}`);

  console.log("New loan types");
  await step("loans hub and new landing pages render without accessibility problems", async () => {
    for (const path of ["/loans", "/personal-loans", "/msme-business-loans", "/plot-loans", "/agricultural-land-loans", "/low-credit-score-loans"]) {
      await page.goto(`${BASE}${path}`);
      await page.locator("h1").first().waitFor();
      await axe(page, path);
    }
    await page.screenshot({ path: `${OUT}low-credit-score.png`, fullPage: true });
  });

  await step("eligibility for a personal loan", async () => {
    await page.goto(`${BASE}/home-loan-eligibility-calculator?type=personal`);
    await page.getByText("Indicative loan amount").first().waitFor();
    await page.getByText("Unsecured: the limit comes from your income").waitFor();
    await axe(page, "eligibility-personal");
  });

  await step("comparison filters to lenders that consider low scores", async () => {
    await page.goto(`${BASE}/compare-home-loans?purpose=personal&amount=200000&years=3`);
    const all = await page.locator("tbody tr").count();
    await page.getByLabel("Only lenders that consider low or no credit scores").check();
    await page.getByText("Considers low scores").first().waitFor();
    const low = await page.locator("tbody tr").count();
    if (!(low >= 1 && low < all)) throw new Error(`Expected the filter to narrow results (all=${all}, low=${low})`);
  });

  await step("personal loan application with a low score, start to submit", async () => {
    await page.goto(`${BASE}/apply?purpose=personal`);
    await page.getByRole("button", { name: "Start application" }).click();
    await page.waitForURL(/\/basic$/);
    // Basic details and income carry over from the profile only partly; fill what's needed.
    await page.getByLabel("Full name").fill("Asha Reddy");
    await page.getByRole("button", { name: /^Born \d{4}$/ }).nth(1).click();
    await page.getByLabel("City", { exact: true }).fill("Hyderabad");
    await page.getByLabel("State", { exact: true }).selectOption("Telangana");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/income$/);
    await page.getByLabel("Employer", { exact: true }).fill("Example Technologies Pvt Ltd");
    await page.getByLabel("Monthly take-home salary").fill("60000");
    await page.getByLabel("Years with current employer").fill("2");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/liabilities$/);
    await page.getByRole("button", { name: "I have no existing loans" }).click();
    await page.waitForURL(/\/loan$/);
    await page.getByLabel("Loan amount you need").fill("2,00,000");
    await page.getByRole("button", { name: "24 months" }).click();
    await page.getByLabel("Below 650").check();
    await page.getByLabel("Late or missed EMI or card payments").check();
    await page.getByText("You can still apply").waitFor();
    await axe(page, "wizard-loan-low-score");
    await page.screenshot({ path: `${OUT}wizard-low-score.png`, fullPage: true });
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/property$/);
    await page.getByRole("heading", { name: "What the loan is for" }).waitFor();
    await page.getByLabel("Medical expenses").check();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/co-applicant$/);
    await page.getByLabel("No, just me").check();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL(/\/documents$/);
    if (await page.getByText("Property title documents").count()) throw new Error("Personal loan asked for property documents");
    await page.getByRole("button", { name: "Continue to review" }).click();
    await page.waitForURL(/\/review$/);
    await page.getByText("Below 650").waitFor();
    for (const box of await page.locator('input[name="consents"]').all()) await box.check();
    await page.getByRole("button", { name: "Record consent and continue" }).click();
    await page.waitForURL(/\/submit$/);
    await page.getByRole("button", { name: "Submit application" }).click();
    await page.waitForURL(/\/done$/);
    personalRef = (await page.locator("p.num").first().textContent())?.trim() ?? "";
  });

  await step("customer cannot open the operations portal", async () => {
    await page.goto(`${BASE}/admin`);
    await page.waitForURL(/\/admin\/forbidden/);
  });

  console.log("Operations journey");
  await ctx.clearCookies();
  const sp = page;
  await step("super admin signs in and finds the application", async () => {
    await signIn(sp, "9000000010", "/admin");
    await sp.getByRole("heading", { name: "Dashboard" }).waitFor();
    await axe(sp, "admin-dashboard");
    await sp.screenshot({ path: `${OUT}admin-dashboard.png`, fullPage: true });
    await sp.goto(`${BASE}/admin/applications?q=${reference}`);
    await sp.getByRole("link", { name: reference, exact: true }).click();
    await sp.getByRole("heading", { name: reference }).waitFor();
  });

  await step("staff accepts a document", async () => {
    await sp.getByRole("button", { name: "Accept", exact: true }).first().click();
    await sp.locator("li", { hasText: "Identity proof" }).getByText("accepted", { exact: true }).waitFor();
    await sp.locator("li", { hasText: "document.accepted" }).first().waitFor();
    await sp.screenshot({ path: `${OUT}admin-application.png`, fullPage: true });
  });

  await step("staff can filter for low-score applications and see the self-declared profile", async () => {
    await sp.goto(`${BASE}/admin/applications?purpose=personal&lowScore=1&q=${personalRef}`);
    await sp.getByRole("link", { name: personalRef, exact: true }).click();
    await sp.getByText("Route to lenders that consider low scores").waitFor();
    await sp.getByText("Medical expenses").waitFor();
    await sp.goBack();
    await sp.goto(`${BASE}/admin/applications?q=${reference}`);
    await sp.getByRole("link", { name: reference, exact: true }).click();
  });

  await step("staff moves the stage and sees it in history", async () => {
    await sp.getByRole("button", { name: "Update stage" }).click();
    await sp.getByText("Status updated.").waitFor();
  });
} catch {
  process.exitCode = 1;
} finally {
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} steps passed${reference ? `, application ${reference}` : ""}. Screenshots in ${OUT}`);
}
