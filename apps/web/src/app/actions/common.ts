"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n";
import { LOCALE_COOKIE } from "@/lib/i18n-server";
import { clearSessionCookie, getSessionToken } from "@/server/auth/session";
import { revokeSession } from "@/server/auth/otp";

export async function setLocaleAction(formData: FormData) {
  const v = formData.get("locale");
  const back = String(formData.get("back") ?? "/");
  if (isLocale(v)) {
    (await cookies()).set(LOCALE_COOKIE, v, { path: "/", maxAge: 365 * 24 * 3600, sameSite: "lax" });
  }
  redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/");
}

export async function signOutAction() {
  const token = await getSessionToken();
  if (token) await revokeSession(token);
  await clearSessionCookie();
  redirect("/");
}
