import "server-only";
import { cookies } from "next/headers";
import { dictionaries, isLocale, type Locale } from "./i18n";

export const LOCALE_COOKIE = "la_lang";

export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : "en";
}

export async function getDict() {
  const locale = await getLocale();
  return { locale, t: dictionaries[locale] };
}
