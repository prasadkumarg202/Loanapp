"use server";
import { redirect } from "next/navigation";
import { phoneSchema, otpSchema } from "@/lib/validation";
import { requestOtp, verifyOtp } from "@/server/auth/otp";
import { clientIpHash, currentUser, setSessionCookie, userAgent } from "@/server/auth/session";

export type LoginState =
  | { step: "phone"; error?: string; phone?: string }
  | { step: "code"; challengeId: string; phone: string; devCode?: string; error?: string; resent?: boolean };

function safeNext(v: FormDataEntryValue | null): string {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : "/account";
}

export async function loginAction(prev: LoginState, form: FormData): Promise<LoginState> {
  const intent = form.get("intent");
  if (intent === "send" || intent === "resend") {
    const parsed = phoneSchema.safeParse({ phone: form.get("phone") });
    if (!parsed.success) return { step: "phone", error: parsed.error.issues[0]?.message, phone: String(form.get("phone") ?? "") };
    const res = await requestOtp(parsed.data.phone, await clientIpHash());
    if (!res.ok) {
      const error = res.error === "rate_limited" ? "Too many codes requested. Please wait a while before trying again." : "Enter a valid 10-digit Indian mobile number.";
      return prev.step === "code" ? { ...prev, error } : { step: "phone", error, phone: parsed.data.phone };
    }
    return { step: "code", challengeId: res.challengeId, phone: parsed.data.phone, devCode: res.devCode, resent: intent === "resend" };
  }

  if (prev.step !== "code") return { step: "phone" };
  const parsed = otpSchema.safeParse({ challengeId: prev.challengeId, code: form.get("code") });
  if (!parsed.success) return { ...prev, error: "Enter the 6-digit code.", resent: false };
  // "Add your mobile number" for a signed-in Google account: link, don't switch accounts.
  const signedIn = form.get("mode") === "link" ? await currentUser() : null;
  const linkUserId = signedIn && !signedIn.phone ? signedIn.id : null;
  const res = await verifyOtp(parsed.data.challengeId, parsed.data.code, await userAgent(), linkUserId);
  if (!res.ok) {
    const error = {
      invalid_code: "That code isn't right. Check the SMS and try again.",
      expired: "That code has expired. Send a new one.",
      too_many_attempts: "Too many wrong attempts. Send a new code.",
      phone_in_use: "This number already has its own account. Sign out and sign in with the number instead.",
    }[res.error];
    return { ...prev, error, resent: false };
  }
  if (res.sessionToken) await setSessionCookie(res.sessionToken);
  redirect(safeNext(form.get("next")));
}
