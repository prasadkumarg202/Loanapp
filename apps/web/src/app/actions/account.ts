"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fieldErrors, ticketSchema, type FieldErrors } from "@/lib/validation";
import { AppError } from "@/server/applications/service";
import { requireUser } from "@/server/auth/session";
import {
  createTicket,
  replyTicket,
  requestAccountDeletion,
  savePreferences,
  saveProfile,
  withdrawConsent,
} from "@/server/customer/service";

export type FormState = { ok?: boolean; message?: string; errors?: FieldErrors };

export async function ticketAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account/support");
  const parsed = ticketSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), message: "Please fix the highlighted fields." };
  let id: string;
  try {
    id = (await createTicket(user, { ...parsed.data, applicationId: parsed.data.applicationId || undefined })).id;
  } catch (e) {
    if (e instanceof AppError) return { message: e.message };
    throw e;
  }
  redirect(`/account/support/${id}?created=1`);
}

export async function ticketReplyAction(ticketId: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(`/account/support/${ticketId}`);
  const body = String(form.get("body") ?? "").trim();
  if (body.length < 2) return { errors: { body: "Write a reply first" } };
  try {
    await replyTicket(user, ticketId, body.slice(0, 5000));
  } catch (e) {
    if (e instanceof AppError) return { message: e.message };
    throw e;
  }
  revalidatePath(`/account/support/${ticketId}`);
  return { ok: true };
}

const profileSchema = z.object({
  fullName: z.string().trim().max(120),
  email: z.union([z.literal(""), z.email("Enter a valid email address")]),
  language: z.enum(["en", "hi", "te"]),
});

export async function profileAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account/settings");
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  await saveProfile(user, parsed.data);
  revalidatePath("/account", "layout");
  return { ok: true, message: "Profile saved." };
}

export async function preferencesAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account/settings");
  await savePreferences(user, {
    sms: form.get("sms") === "on",
    email: form.get("email") === "on",
    whatsapp: form.get("whatsapp") === "on",
    draftReminders: form.get("draftReminders") === "on",
  });
  revalidatePath("/account/settings");
  return { ok: true, message: "Notification preferences saved." };
}

export async function withdrawConsentAction(consentId: string) {
  const user = await requireUser("/account/privacy");
  await withdrawConsent(user, consentId).catch((e) => {
    if (!(e instanceof AppError)) throw e;
  });
  revalidatePath("/account/privacy");
}

export async function deletionRequestAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account/privacy");
  if (form.get("confirm") !== "DELETE") return { errors: { confirm: "Type DELETE to confirm" } };
  await requestAccountDeletion(user);
  revalidatePath("/account/privacy");
  return { ok: true, message: "Request received. We'll confirm by SMS once it's done." };
}
