import { AccountNav } from "@/components/account/AccountNav";
import { Container } from "@/components/ui";
import { getDict } from "@/lib/i18n-server";
import { listOwnApplications } from "@/server/applications/service";
import { requireUser } from "@/server/auth/session";

export const metadata = { robots: { index: false } };

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/account");
  const { t } = await getDict();
  const apps = await listOwnApplications(user);
  const tasks = apps.reduce((s, a) => s + a.customer_tasks, 0);
  return (
    <Container className="py-8 md:py-12">
      <p className="mb-6 text-sm text-muted">Signed in as {user.phone ? <span className="num">{user.phone.replace(/^\+91/, "+91 ")}</span> : (user.email ?? user.fullName ?? "your Google account")}{user.phone && user.fullName ? `, ${user.fullName}` : ""}</p>
      <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
        <AccountNav items={[
          { href: "/account", label: t.account.overview, badge: tasks },
          { href: "/account/documents", label: t.account.documents },
          { href: "/account/support", label: t.account.support },
          { href: "/account/settings", label: t.account.settings },
          { href: "/account/privacy", label: t.account.privacy },
        ]} />
        <div className="min-w-0">{children}</div>
      </div>
    </Container>
  );
}
