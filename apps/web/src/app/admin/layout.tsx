import Link from "next/link";
import { signOutAction } from "@/app/actions/common";
import { Logo } from "@/components/site/Logo";
import { Badge, Button } from "@/components/ui";
import { ROLE_LABELS, type StaffRole } from "@/lib/domain";
import { can, type Permission } from "@/server/auth/permissions";
import { currentUser } from "@/server/auth/session";

export const metadata = { title: { default: "Operations", template: "%s | Operations" }, robots: { index: false } };

const NAV: { href: string; label: string; perm: Permission }[] = [
  { href: "/admin", label: "Dashboard", perm: "admin.dashboard" },
  { href: "/admin/applications", label: "Applications", perm: "applications.view" },
  { href: "/admin/tickets", label: "Support tickets", perm: "tickets.view" },
  { href: "/admin/lenders", label: "Lenders and rates", perm: "lenders.view" },
  { href: "/admin/integrations", label: "Integrations", perm: "integrations.view" },
  { href: "/admin/seo", label: "SEO and indexing", perm: "seo.manage" },
  { href: "/admin/audit", label: "Audit log", perm: "audit.view" },
  { href: "/admin/users", label: "Staff and privacy", perm: "users.manage" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const roles = user?.roles ?? [];
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-paper">
        <div className="flex h-14 items-center justify-between gap-4 px-4 md:px-6">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="no-underline hover:no-underline"><Logo className="text-lg" /></Link>
            <Badge tone="info">Operations</Badge>
          </div>
          {user && (
            <div className="flex items-center gap-3 text-sm">
              <span className="hidden text-muted md:inline">{user.fullName ?? user.phone}, {roles.map((r) => ROLE_LABELS[r as StaffRole] ?? r).join(", ")}</span>
              <Link href="/">Site</Link>
              <form action={signOutAction}><Button variant="ghost" size="sm" type="submit">Sign out</Button></form>
            </div>
          )}
        </div>
      </header>
      <div className="grid md:grid-cols-[210px_1fr]">
        <nav aria-label="Operations" className="flex gap-1 overflow-x-auto border-b border-line bg-paper p-2 md:min-h-[calc(100dvh-3.5rem)] md:flex-col md:border-r md:border-b-0 md:p-3">
          {NAV.filter((n) => can(roles, n.perm)).map((n) => (
            <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-ink no-underline hover:bg-canvas hover:no-underline">{n.label}</Link>
          ))}
        </nav>
        <main id="main" className="min-w-0 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
