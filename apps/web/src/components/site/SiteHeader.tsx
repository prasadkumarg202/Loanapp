import Link from "next/link";
import { Menu } from "lucide-react";
import { getDict } from "@/lib/i18n-server";
import { currentUser } from "@/server/auth/session";
import { signOutAction } from "@/app/actions/common";
import { Button, Container } from "@/components/ui";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Logo } from "./Logo";

export async function SiteHeader() {
  const { locale, t } = await getDict();
  const user = await currentUser();
  const links = [
    { href: "/home-loans", label: t.nav.homeLoans },
    { href: "/compare-home-loans", label: t.nav.compare },
    { href: "/calculators", label: t.nav.calculators },
    { href: "/guides", label: t.nav.guides },
    { href: "/contact", label: t.nav.support },
  ];
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:bg-paper focus:p-2">
        Skip to content
      </a>
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link href="/" className="no-underline hover:no-underline">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-[15px] font-medium text-ink no-underline hover:bg-canvas hover:no-underline">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <div className="hidden sm:block"><LanguageSwitcher locale={locale} /></div>
          {user ? (
            <>
              {user.roles.length > 0 && (
                <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link href="/admin">Operations</Link></Button>
              )}
              <Button asChild variant="outline" size="sm"><Link href="/account">{t.nav.myAccount}</Link></Button>
              <form action={signOutAction} className="hidden sm:block">
                <Button variant="ghost" size="sm" type="submit">{t.nav.signOut}</Button>
              </form>
            </>
          ) : (
            <Button asChild variant="outline" size="sm"><Link href="/login">{t.nav.signIn}</Link></Button>
          )}
          <details className="relative lg:hidden">
            <summary className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-md border border-line" aria-label="Menu">
              <Menu size={18} />
            </summary>
            <nav aria-label="Mobile" className="absolute right-0 mt-2 w-60 rounded-md border border-line bg-paper p-2 shadow-[var(--shadow-panel)]">
              <div className="border-b border-line px-3 pt-1 pb-3 sm:hidden"><LanguageSwitcher locale={locale} /></div>
              {links.map((l) => (
                <Link key={l.href} href={l.href} className="block rounded px-3 py-2 text-ink no-underline hover:bg-canvas">{l.label}</Link>
              ))}
              {user && (
                <form action={signOutAction}>
                  <button type="submit" className="block w-full rounded px-3 py-2 text-left text-ink hover:bg-canvas">{t.nav.signOut}</button>
                </form>
              )}
            </nav>
          </details>
        </div>
      </Container>
    </header>
  );
}
