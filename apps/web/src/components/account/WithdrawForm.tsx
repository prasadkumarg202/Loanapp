"use client";
import { useActionState, useState } from "react";
import type { StepState } from "@/app/actions/apply";
import { Button, Field, Notice, Textarea } from "@/components/ui";

export function WithdrawForm({ action, isDraft }: { action: (s: StepState, f: FormData) => Promise<StepState>; isDraft: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<StepState, FormData>(action, {});
  if (!open) return <Button variant="danger" size="sm" onClick={() => setOpen(true)}>{isDraft ? "Delete this draft" : "Withdraw application"}</Button>;
  return (
    <form action={formAction} className="space-y-3 rounded-lg border border-red/30 bg-red-tint/40 p-4">
      <p className="text-sm">{isDraft ? "The draft and anything you entered will be deleted. This can't be undone." : "We'll close the application and, if it has already gone to a lender, tell them you've withdrawn."}</p>
      {!isDraft && (
        <Field label="Reason (optional)" htmlFor="reason">
          <Textarea id="reason" name="reason" maxLength={300} className="min-h-16" />
        </Field>
      )}
      {state.message && <Notice tone="danger">{state.message}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" variant="danger" size="sm" disabled={pending}>{pending ? "Working…" : isDraft ? "Delete draft" : "Confirm withdrawal"}</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Keep it</Button>
      </div>
    </form>
  );
}
