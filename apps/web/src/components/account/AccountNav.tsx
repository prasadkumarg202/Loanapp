"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";

export function AccountNav({ items }: { items: { href: string; label: string; badge?: number }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Account" className="flex gap-1 overflow-x-auto border-b border-line pb-px lg:flex-col lg:border-b-0 lg:border-r lg:pr-4">
      {items.map((i) => {
        const active = i.href === "/account" ? path === "/account" || path.startsWith("/account/applications") : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined}
            className={cn("flex items-center justify-between gap-3 whitespace-nowrap rounded-md px-3 py-2 text-[15px] text-ink no-underline hover:bg-canvas hover:no-underline", active && "bg-sky font-semibold text-blue-dark")}>
            {i.label}
            {i.badge ? <span className="num rounded-full bg-amber-tint px-2 text-xs font-semibold text-amber">{i.badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
