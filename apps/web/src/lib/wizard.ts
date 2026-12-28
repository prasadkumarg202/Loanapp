export const WIZARD_STEPS = [
  { n: 1, key: "mobile", label: "Mobile verified" },
  { n: 2, key: "basic", label: "Basic details" },
  { n: 3, key: "income", label: "Employment and income" },
  { n: 4, key: "liabilities", label: "Existing loans" },
  { n: 5, key: "loan", label: "Loan requirements" },
  { n: 6, key: "property", label: "Property" },
  { n: 7, key: "co-applicant", label: "Co-applicant" },
  { n: 8, key: "documents", label: "Documents" },
  { n: 9, key: "review", label: "Review and consent" },
  { n: 10, key: "submit", label: "Submit" },
] as const;

export type StepKey = (typeof WIZARD_STEPS)[number]["key"];
export const stepByKey = (k: string) => WIZARD_STEPS.find((s) => s.key === k);
export const stepByNumber = (n: number) => WIZARD_STEPS.find((s) => s.n === n) ?? WIZARD_STEPS[1];
export const nextStep = (k: StepKey) => WIZARD_STEPS[WIZARD_STEPS.findIndex((s) => s.key === k) + 1]?.key ?? "submit";
export const prevStep = (k: StepKey) => WIZARD_STEPS[WIZARD_STEPS.findIndex((s) => s.key === k) - 1]?.key ?? "basic";

/** Step 6 asks different questions depending on what the loan is for. */
export function stepLabel(key: StepKey, purpose: string): string {
  if (key !== "property") return WIZARD_STEPS.find((s) => s.key === key)!.label;
  if (purpose === "personal") return "What the loan is for";
  if (purpose === "msme_business") return "Business details";
  if (purpose === "agricultural_land") return "Land details";
  if (purpose === "plot_purchase") return "Plot details";
  return "Property";
}
