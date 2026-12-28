import Link from "next/link";
import { Check } from "lucide-react";
import { Container } from "@/components/ui";
import { purposeLabel } from "@/lib/domain";
import { WIZARD_STEPS, stepLabel, type StepKey } from "@/lib/wizard";

export function WizardShell({
  appId,
  reference,
  purpose,
  current,
  reached,
  children,
}: {
  appId: string;
  reference: string;
  purpose: string;
  current: StepKey;
  reached: number;
  children: React.ReactNode;
}) {
  const active = WIZARD_STEPS.find((s) => s.key === current)!;
  return (
    <Container className="py-8 md:py-12">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-4">
        <p className="text-sm text-muted">
          {purposeLabel(purpose)} application <span className="num font-semibold text-ink">{reference}</span>
        </p>
        <p className="text-sm text-muted">Saved automatically each time you continue. <Link href="/account">Finish later</Link></p>
      </div>
      <div className="grid gap-10 lg:grid-cols-[240px_1fr]">
        <nav aria-label="Application steps">
          <p className="mb-3 text-sm font-semibold lg:hidden">Step {active.n} of {WIZARD_STEPS.length}: {stepLabel(active.key, purpose)}</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-line lg:hidden" aria-hidden>
            <div className="h-full bg-blue" style={{ width: `${(active.n / WIZARD_STEPS.length) * 100}%` }} />
          </div>
          <ol className="hidden space-y-1 lg:block">
            {WIZARD_STEPS.map((s) => {
              const done = s.n === 1 || s.n < reached;
              const isCurrent = s.key === current;
              const reachable = s.n > 1 && s.n <= reached;
              const inner = (
                <>
                  <span className={`num flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${isCurrent ? "border-blue bg-blue text-white" : done ? "border-teal bg-teal-tint text-teal-text" : "border-line-strong text-muted"}`}>
                    {done && !isCurrent ? <Check size={13} strokeWidth={3} /> : s.n}
                  </span>
                  <span className={isCurrent ? "font-semibold text-ink" : done ? "text-ink-soft" : "text-muted"}>{stepLabel(s.key, purpose)}</span>
                </>
              );
              return (
                <li key={s.key}>
                  {reachable && !isCurrent ? (
                    <Link href={`/apply/${appId}/${s.key}`} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm no-underline hover:bg-canvas hover:no-underline">{inner}</Link>
                  ) : (
                    <span aria-current={isCurrent ? "step" : undefined} className={`flex items-center gap-3 rounded-md px-2 py-1.5 text-sm ${isCurrent ? "bg-sky" : ""}`}>{inner}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
        <section aria-labelledby="step-title" className="min-w-0 max-w-2xl">
          <h1 id="step-title" className="text-3xl">{stepLabel(active.key, purpose)}</h1>
          <div className="mt-6">{children}</div>
        </section>
      </div>
    </Container>
  );
}
