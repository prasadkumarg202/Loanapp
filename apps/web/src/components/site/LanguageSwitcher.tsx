"use client";
import { usePathname } from "next/navigation";
import { useId, useRef } from "react";
import { setLocaleAction } from "@/app/actions/common";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/lib/i18n";

export function LanguageSwitcher({ locale }: { locale: Locale }) {
  const path = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  return (
    <form ref={form} action={setLocaleAction} className="flex items-center">
      <input type="hidden" name="back" value={path} />
      <label htmlFor={id} className="sr-only">Language</label>
      <select
        id={id}
        name="locale"
        defaultValue={locale}
        onChange={() => form.current?.requestSubmit()}
        className="h-8 rounded-md border border-line bg-paper px-2 text-sm text-ink"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>{LOCALE_NAMES[l]}</option>
        ))}
      </select>
      <noscript><button type="submit" className="ml-1 text-sm">Go</button></noscript>
    </form>
  );
}
