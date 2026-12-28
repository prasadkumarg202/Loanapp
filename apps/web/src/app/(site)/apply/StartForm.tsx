"use client";
import Link from "next/link";
import { useActionState } from "react";
import { startAction } from "@/app/actions/apply";
import { Button, Notice } from "@/components/ui";
import { LOAN_PURPOSES, PURPOSE_GROUPS, STATUS_META, type ApplicationStatus } from "@/lib/domain";

type S = Awaited<ReturnType<typeof startAction>>;

export function StartForm({ purpose, product }: { purpose?: string; product?: string }) {
  const [state, action, pending] = useActionState<S, FormData>(startAction, {});
  return (
    <form action={action} className="space-y-6">
      {product && <input type="hidden" name="product" value={product} />}
      <fieldset>
        <legend className="mb-3 font-display text-lg font-semibold">What is the loan for?</legend>
        <div className="space-y-6">
          {PURPOSE_GROUPS.map((g) => (
            <div key={g.key}>
              <p className="mb-2 text-sm font-semibold text-muted">{g.label}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {LOAN_PURPOSES.filter((p) => p.group === g.key).map((p) => (
                  <label key={p.value} className="flex cursor-pointer gap-3 rounded-lg border border-line p-4 has-[:checked]:border-blue has-[:checked]:bg-sky">
                    <input type="radio" name="purpose" value={p.value} defaultChecked={(purpose ?? "purchase") === p.value} className="mt-1 h-4 w-4 accent-blue" />
                    <span><span className="block font-semibold">{p.label}</span><span className="block text-sm text-muted">{p.short}</span></span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        {state.errors?.purpose && <p className="mt-2 text-sm text-red">{state.errors.purpose}</p>}
      </fieldset>
      {state.duplicates?.length ? (
        <Notice tone="warn" title="You already have an active application for this">
          <ul className="my-2 space-y-1">
            {state.duplicates.map((d) => (
              <li key={d.id}><Link href={`/account/applications/${d.id}`} className="num">{d.reference_no}</Link> — {STATUS_META[d.status as ApplicationStatus]?.label ?? d.status}</li>
            ))}
          </ul>
          Applying twice for the same loan can slow both down. If this is a different property, you can start another.
          <div className="mt-3"><Button type="submit" name="allowDuplicate" value="1" variant="outline" size="sm" disabled={pending}>Start a separate application</Button></div>
        </Notice>
      ) : state.message ? <Notice tone="danger">{state.message}</Notice> : null}
      <Button type="submit" size="lg" disabled={pending}>{pending ? "Starting…" : "Start application"}</Button>
      <p className="text-sm text-muted">It takes about 10 minutes. Have your income details handy; documents can be added later.</p>
    </form>
  );
}
