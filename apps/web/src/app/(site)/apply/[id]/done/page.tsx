import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, Container, Notice, Panel } from "@/components/ui";
import { STATUS_META } from "@/lib/domain";
import { AppError, getOwnApplication } from "@/server/applications/service";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Application submitted", robots: { index: false } };

export default async function DonePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/apply/${id}/done`);
  const full = await getOwnApplication(user, id).catch((e) => (e instanceof AppError ? null : Promise.reject(e)));
  if (!full || full.app.status === "draft") notFound();
  const meta = STATUS_META[full.app.status];
  const customerTasks = full.tasks.filter((t) => t.status === "open" && t.responsible === "customer");
  return (
    <Container className="max-w-2xl py-16">
      <Panel className="p-8">
        <p className="text-sm text-muted">Reference</p>
        <p className="num font-display text-3xl font-bold">{full.app.reference_no}</p>
        <h1 className="mt-6 text-3xl">Application received</h1>
        <p className="mt-3 text-ink-soft">We&apos;ve sent a confirmation to your mobile{full.applicant?.email ? " and email" : ""}. Current status: <strong>{meta.label}</strong>. {meta.explain}</p>
        {customerTasks.length > 0 && (
          <Notice tone="warn" className="mt-6" title={`${customerTasks.length} thing${customerTasks.length > 1 ? "s" : ""} for you to do`}>
            <ul className="list-disc pl-5">{customerTasks.slice(0, 5).map((t) => <li key={t.id}>{t.title}</li>)}</ul>
          </Notice>
        )}
        <Notice tone="info" className="mt-4">This confirms we received your application. It is not a loan approval or an offer of credit.</Notice>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild><Link href={`/account/applications/${id}`}>Track this application</Link></Button>
          {customerTasks.length > 0 && <Button asChild variant="outline"><Link href={`/account/applications/${id}?tab=documents`}>Upload documents</Link></Button>}
        </div>
      </Panel>
    </Container>
  );
}
