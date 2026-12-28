"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import {
  basicDetailsSchema,
  businessSchema,
  loanUseSchema,
  coApplicantsSchema,
  fieldErrors,
  incomeSchema,
  liabilitiesSchema,
  loanRequirementSchema,
  propertySchema,
  purposeSchema,
  reviewSchema,
  type FieldErrors,
} from "@/lib/validation";
import { nextStep, type StepKey } from "@/lib/wizard";
import {
  AppError,
  markDocumentsStepSeen,
  recordConsents,
  requestWithdrawal,
  saveBasicDetails,
  saveCoApplicants,
  saveIncome,
  saveLiabilities,
  saveBusiness,
  saveLoanRequirement,
  saveLoanUse,
  saveProperty,
  startApplication,
  submitApplication,
} from "@/server/applications/service";
import { clientIpHash, requireUserWithPhone, userAgent } from "@/server/auth/session";
import { linkReferral } from "@/server/customer/service";

export type StepState = { errors?: FieldErrors; message?: string };

async function runStep<S extends z.ZodType>(
  appId: string,
  step: StepKey,
  schema: S,
  raw: unknown,
  save: (user: Awaited<ReturnType<typeof requireUserWithPhone>>, data: z.infer<S>) => Promise<void>,
): Promise<StepState> {
  const user = await requireUserWithPhone(`/apply/${appId}/${step}`);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), message: "Please fix the highlighted fields." };
  try {
    await save(user, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { message: e.message };
    throw e;
  }
  revalidatePath(`/apply/${appId}`, "layout");
  redirect(`/apply/${appId}/${nextStep(step)}`);
}

const obj = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string"));

export async function startAction(_: StepState, form: FormData): Promise<StepState & { duplicates?: { id: string; reference_no: string; status: string }[] }> {
  const user = await requireUserWithPhone("/apply");
  const purpose = purposeSchema.safeParse(form.get("purpose"));
  if (!purpose.success) return { errors: { purpose: "Choose what the loan is for" } };
  let id: string;
  try {
    const res = await startApplication(user, purpose.data, form.get("allowDuplicate") === "1");
    id = res.applicationId;
  } catch (e) {
    if (e instanceof AppError && e.code === "duplicate") {
      return { message: e.message, duplicates: (e as AppError & { otherActive: { id: string; reference_no: string; status: string }[] }).otherActive };
    }
    throw e;
  }
  const product = form.get("product");
  const ref = (await cookies()).get("la_ref")?.value;
  if (ref) await linkReferral(ref, user.id, id);
  redirect(`/apply/${id}/basic${typeof product === "string" && product ? `?product=${encodeURIComponent(product)}` : ""}`);
}

export async function basicAction(appId: string, _: StepState, form: FormData) {
  return runStep(appId, "basic", basicDetailsSchema, obj(form), (u, d) => saveBasicDetails(u, appId, d));
}
export async function incomeAction(appId: string, _: StepState, form: FormData) {
  return runStep(appId, "income", incomeSchema, obj(form), (u, d) => saveIncome(u, appId, d));
}
export async function liabilitiesAction(appId: string, _: StepState, form: FormData) {
  const items: Record<string, unknown>[] = [];
  const count = Number(form.get("count") ?? 0);
  for (let i = 0; i < Math.min(count, 15); i++) {
    if (form.get(`items.${i}.liabilityType`) === null) continue;
    items.push({
      liabilityType: form.get(`items.${i}.liabilityType`),
      lenderName: form.get(`items.${i}.lenderName`) ?? "",
      monthlyEmi: form.get(`items.${i}.monthlyEmi`),
      outstandingAmount: form.get(`items.${i}.outstandingAmount`) || 0,
    });
  }
  return runStep(appId, "liabilities", liabilitiesSchema, { items }, (u, d) => saveLiabilities(u, appId, d));
}
export async function loanAction(appId: string, _: StepState, form: FormData) {
  const raw = obj(form);
  const tenureMonths = raw.tenureUnit === "months" ? Number(raw.tenure ?? 0) : Number(raw.tenure ?? 0) * 12;
  return runStep(
    appId,
    "loan",
    loanRequirementSchema,
    { ...raw, tenureMonths, creditConcerns: form.getAll("creditConcerns").filter((v) => typeof v === "string") },
    (u, d) => saveLoanRequirement(u, appId, d),
  );
}
export async function loanUseAction(appId: string, _: StepState, form: FormData) {
  return runStep(appId, "property", loanUseSchema, obj(form), (u, d) => saveLoanUse(u, appId, d));
}
export async function businessAction(appId: string, _: StepState, form: FormData) {
  return runStep(appId, "property", businessSchema, obj(form), (u, d) => saveBusiness(u, appId, d));
}
export async function propertyAction(appId: string, _: StepState, form: FormData) {
  return runStep(appId, "property", propertySchema, obj(form), (u, d) => saveProperty(u, appId, d));
}
export async function coApplicantAction(appId: string, _: StepState, form: FormData) {
  const has = form.get("hasCoApplicant");
  const people: Record<string, unknown>[] = [];
  if (has === "yes") {
    for (let i = 0; i < 3; i++) {
      if (!form.get(`people.${i}.fullName`)) continue;
      people.push({
        fullName: form.get(`people.${i}.fullName`),
        relationship: form.get(`people.${i}.relationship`),
        dateOfBirth: form.get(`people.${i}.dateOfBirth`),
        employmentType: form.get(`people.${i}.employmentType`),
        monthlyNetIncome: form.get(`people.${i}.monthlyNetIncome`) || 0,
        existingMonthlyEmis: form.get(`people.${i}.existingMonthlyEmis`) || 0,
      });
    }
    if (!people.length) return { errors: { "people.0.fullName": "Add the co-applicant's details, or choose No" }, message: "Please fix the highlighted fields." };
  }
  return runStep(appId, "co-applicant", coApplicantsSchema, { hasCoApplicant: has, people }, (u, d) => saveCoApplicants(u, appId, d));
}
export async function documentsContinueAction(appId: string) {
  const user = await requireUserWithPhone(`/apply/${appId}/documents`);
  await markDocumentsStepSeen(user, appId);
  redirect(`/apply/${appId}/review`);
}
export async function reviewAction(appId: string, _: StepState, form: FormData) {
  const user = await requireUserWithPhone(`/apply/${appId}/review`);
  const parsed = reviewSchema.safeParse({ consents: form.getAll("consents") });
  if (!parsed.success) return { message: "Please review the consents." };
  try {
    await recordConsents(user, appId, parsed.data.consents, await clientIpHash(), await userAgent());
  } catch (e) {
    if (e instanceof AppError) return { message: e.message };
    throw e;
  }
  redirect(`/apply/${appId}/submit`);
}
export async function submitAction(appId: string, _: StepState, form: FormData): Promise<StepState> {
  const user = await requireUserWithPhone(`/apply/${appId}/submit`);
  const key = String(form.get("idempotencyKey") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(key)) return { message: "Please reload the page and try again." };
  try {
    await submitApplication(user, appId, key);
  } catch (e) {
    if (e instanceof AppError) return { message: e.message };
    throw e;
  }
  revalidatePath("/account");
  redirect(`/apply/${appId}/done`);
}
export async function withdrawAction(appId: string, _: StepState, form: FormData): Promise<StepState> {
  const user = await requireUserWithPhone(`/account/applications/${appId}`);
  try {
    await requestWithdrawal(user, appId, String(form.get("reason") ?? ""));
  } catch (e) {
    if (e instanceof AppError) return { message: e.message };
    throw e;
  }
  revalidatePath("/account");
  redirect("/account?withdrawn=1");
}

