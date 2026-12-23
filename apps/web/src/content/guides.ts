import type { ContentPage } from "./types";

export const GUIDES: ContentPage[] = [
  {
    slug: "loan-terms-explained",
    title: "Home loan terms, in plain words",
    summary: "EMI, LTV, FOIR, sanction, disbursement, pre-EMI and more — what each one means for you.",
    body: [
      { ul: [
        "EMI — the fixed monthly payment covering interest and part of the principal.",
        "Principal — the amount you borrowed and still owe.",
        "Tenure — how long you have to repay, in months or years.",
        "LTV (loan-to-value) — the loan as a share of the property's value. RBI caps it by loan size.",
        "FOIR (fixed obligations to income ratio) — the share of your income going to all EMIs. Lenders set a limit.",
        "Sanction letter — the lender's written approval with amount, rate and conditions. Nothing is approved until you have one.",
        "Disbursement — when the lender releases money, in one go or in stages.",
        "Pre-EMI — interest-only payments on the disbursed part while construction is under way.",
        "Spread — the margin a lender adds to a benchmark rate to set your floating rate.",
        "Key fact statement (KFS) — a standard summary of the loan's total cost that lenders must give you.",
      ] },
    ],
  },
  {
    slug: "fixed-vs-floating-rates",
    title: "Fixed, floating and hybrid rates",
    summary: "How each rate type behaves when the market moves, and how to choose.",
    body: [
      { h: "Floating" },
      { p: "Most retail home loans in India are floating, priced as an external benchmark (often the RBI repo rate) plus a spread. When the benchmark changes, your rate changes at the next reset. Lenders usually extend the tenure first when rates rise; you can ask to raise the EMI instead, which saves interest." },
      { h: "Fixed" },
      { p: "The rate is locked for a stated period, often a few years rather than the whole loan. It usually starts higher than floating. Prepaying a fixed-rate loan can carry a charge." },
      { h: "Hybrid" },
      { p: "Fixed for an initial period, floating after. Check exactly when and how it converts." },
      { note: "Ask the lender for the spread, not just today's rate. The spread stays the same for the life of the loan unless your agreement says otherwise, and it's the part you can actually compare." },
    ],
  },
  {
    slug: "credit-score-basics",
    title: "Credit scores and your home loan",
    summary: "What goes into a credit score, why it affects your rate, and how to improve it before you apply.",
    body: [
      { p: "Credit bureaus in India compile your repayment history into a report and a score. Lenders use it to decide whether to lend and, often, at what spread." },
      { ul: ["Paying every EMI and card bill on time matters most.", "Keep credit card balances well below their limits.", "Too many loan or card applications in a short time can lower your score.", "You're entitled to a free credit report from each bureau once a year. Check it for errors and raise disputes with the bureau."] },
      { note: "Checking your own report doesn't lower your score. We never pull your credit report without your explicit consent." },
    ],
  },
  {
    slug: "processing-fees-and-charges",
    title: "Processing fees and other charges",
    summary: "The one-time and ongoing charges on a home loan, and how to compare them.",
    body: [
      { ul: [
        "Processing fee — usually a percentage of the loan, sometimes with a minimum and maximum. GST applies.",
        "Legal and technical (valuation) fees — for checking title and valuing the property.",
        "Stamp duty on the loan agreement or mortgage — set by the state.",
        "Late payment charges — read how they are calculated.",
        "Conversion fee — to move to a lower rate with your own lender.",
        "Prepayment or foreclosure charges — generally not allowed on floating-rate home loans to individuals; may apply to fixed-rate loans.",
      ] },
      { p: "Our comparison adds disclosed fees to total interest so you can see the full cost of each offer side by side." },
    ],
  },
  {
    slug: "prepaying-your-loan",
    title: "Prepaying your home loan",
    summary: "When prepaying makes sense, and why shortening the tenure usually saves more than lowering the EMI.",
    body: [
      { p: "Interest is charged on the outstanding balance, so money you prepay early in the loan saves the most. After a prepayment you can usually choose to keep the EMI and finish sooner, or keep the end date and pay less each month." },
      { ul: ["Keeping the EMI and shortening the tenure saves more interest overall.", "Lowering the EMI eases monthly cash flow if your budget is tight.", "Keep an emergency fund before prepaying; prepaid money is hard to get back."] },
      { note: "Try both options in the EMI calculator's prepayment section to see the difference for your own numbers." },
    ],
  },
  {
    slug: "balance-transfer-checklist",
    title: "Is a balance transfer worth it?",
    summary: "The questions to answer before moving your home loan to a new lender.",
    body: [
      { ol: [
        "Ask your current lender to reset your rate first. A conversion fee is often cheaper than switching.",
        "Add up every switching cost: processing fee with GST, legal and valuation fees, stamp duty, any foreclosure charge.",
        "Compare the new spread, not just today's rate.",
        "Work out the break-even point — how many months until savings cover the costs.",
        "Make sure the remaining tenure is long enough to benefit.",
      ] },
    ],
    cta: [{ label: "Balance transfer calculator", href: "/balance-transfer-calculator" }],
  },
  {
    slug: "first-home-checklist",
    title: "First-home buying checklist",
    summary: "A short, printable list of what to check from first viewing to registration.",
    body: [
      { ol: [
        "Budget: down payment, stamp duty, registration, brokerage, interiors, moving, emergency fund.",
        "Credit report checked and corrected.",
        "Eligibility estimate, with and without a co-applicant.",
        "Project RERA registration verified (new projects).",
        "Title, approvals and occupancy certificate checked (resale or ready homes).",
        "In-principle discussion with at least two lenders.",
        "Sanction letter and key fact statement read in full.",
        "Agreement for sale reviewed, ideally by a lawyer.",
        "Registration completed and originals deposited with the lender against a receipt.",
      ] },
    ],
  },
];
