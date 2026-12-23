import { withdrawConsentAction } from "@/app/actions/account";
import { DeletionForm } from "@/components/account/SettingsForms";
import { Badge, Button, EmptyState, Notice, Panel } from "@/components/ui";
import { CONSENTS, type ConsentType } from "@/lib/validation";
import { requireUser } from "@/server/auth/session";
import { listConsents, listDataRequests } from "@/server/customer/service";

export const metadata = { title: "Privacy and consent" };
const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function PrivacyPage() {
  const user = await requireUser("/account/privacy");
  const [consents, requests] = await Promise.all([listConsents(user), listDataRequests(user)]);
  const deletionOpen = requests.some((r) => r.kind === "account_deletion" && ["open", "in_progress"].includes(r.status));
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl">Privacy and consent</h1>
        <p className="mt-2 text-muted">Every consent you&apos;ve given, when, and for which application. Withdrawing one stops future processing that depends on it.</p>
      </div>
      {consents.length === 0 ? <EmptyState title="No consents yet" body="You'll see them here once you review and submit an application." /> : (
        <Panel className="overflow-x-auto">
          <table className="data-table min-w-[640px]">
            <thead><tr><th>Consent</th><th>Application</th><th>Given</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {consents.map((c) => (
                <tr key={c.id}>
                  <td><p className="font-semibold">{c.consent_type.replace(/_/g, " ")}</p><p className="max-w-sm text-xs text-muted">{CONSENTS[c.consent_type as ConsentType]?.text}</p><p className="text-xs text-muted">Version {c.consent_version}</p></td>
                  <td className="num">{c.reference_no ?? "—"}</td>
                  <td className="num whitespace-nowrap">{dt.format(c.granted_at)}</td>
                  <td>{c.withdrawn_at ? <Badge tone="neutral">Withdrawn {dt.format(c.withdrawn_at)}</Badge> : <Badge tone="success">Active</Badge>}</td>
                  <td className="text-right">
                    {!c.withdrawn_at && (
                      <form action={withdrawConsentAction.bind(null, c.id)}>
                        <Button type="submit" variant="link" size="sm" className="text-red">Withdraw</Button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      <Notice tone="info">If your application has already been sent to a lender, withdrawing consent stops us sharing anything further. The lender keeps what it already received under its own obligations; we&apos;ll tell you who to contact.</Notice>
      <Panel className="p-5">
        <h2 className="text-xl">Delete my account</h2>
        <p className="mt-2 mb-4 text-sm text-ink-soft">We&apos;ll delete your profile and any unsubmitted drafts. Submitted applications and their documents are kept only for the period the law requires, then deleted automatically.</p>
        <DeletionForm pending={deletionOpen} />
      </Panel>
    </div>
  );
}
