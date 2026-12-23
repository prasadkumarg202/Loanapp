import Link from "next/link";
import { DocumentList } from "@/components/documents/DocumentList";
import { EmptyState } from "@/components/ui";
import { purposeLabel, TERMINAL_STATUSES } from "@/lib/domain";
import { checklistStatus, getOwnApplication, listOwnApplications } from "@/server/applications/service";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Documents" };

export default async function DocumentsCentre() {
  const user = await requireUser("/account/documents");
  const apps = (await listOwnApplications(user)).filter((a) => !TERMINAL_STATUSES.includes(a.status) && a.status !== "withdrawal_requested");
  const fulls = await Promise.all(apps.map((a) => getOwnApplication(user, a.id)));
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl">Documents</h1>
        <p className="mt-2 text-muted">Everything you&apos;ve uploaded, and what&apos;s still needed, for each open application. Files are stored privately and each view is logged.</p>
      </div>
      {fulls.length === 0 ? (
        <EmptyState title="No open applications" body="Documents appear here once you start an application." action={<Link href="/apply">Start an application</Link>} />
      ) : (
        fulls.map((f) => (
          <section key={f.app.id} aria-labelledby={`d-${f.app.id}`} className="space-y-3">
            <h2 id={`d-${f.app.id}`} className="text-xl">
              {purposeLabel(f.app.loan_purpose)} <span className="num text-base font-normal text-muted">{f.app.reference_no}</span>
            </h2>
            <DocumentList applicationId={f.app.id} items={checklistStatus(f)} canUpload path="/account/documents" />
          </section>
        ))
      )}
    </div>
  );
}
