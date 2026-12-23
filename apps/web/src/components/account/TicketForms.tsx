"use client";
import { useActionState, useEffect, useRef } from "react";
import { ticketAction, type FormState } from "@/app/actions/account";
import { Button, Field, Input, Notice, Select, Textarea } from "@/components/ui";

export function NewTicketForm({ applications, defaultApplication }: { applications: { id: string; label: string }[]; defaultApplication?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(ticketAction, {});
  const e = state.errors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Topic" htmlFor="category" error={e.category}>
          <Select id="category" name="category" defaultValue="application">
            <option value="application">My application</option>
            <option value="documents">Documents</option>
            <option value="eligibility">Eligibility or rates</option>
            <option value="technical">Something isn&apos;t working</option>
            <option value="complaint">Complaint</option>
            <option value="other">Something else</option>
          </Select>
        </Field>
        <Field label="Application (optional)" htmlFor="applicationId">
          <Select id="applicationId" name="applicationId" defaultValue={defaultApplication ?? ""}>
            <option value="">Not about a specific application</option>
            {applications.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Subject" htmlFor="subject" error={e.subject}>
        <Input id="subject" name="subject" maxLength={200} aria-invalid={!!e.subject} />
      </Field>
      <Field label="Message" htmlFor="body" error={e.body} hint="Don't include OTPs, passwords or full ID numbers.">
        <Textarea id="body" name="body" maxLength={5000} className="min-h-32" aria-invalid={!!e.body} />
      </Field>
      {state.message && <Notice tone="danger">{state.message}</Notice>}
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send request"}</Button>
    </form>
  );
}

export function ReplyForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={formAction} className="space-y-3">
      <Field label="Reply" htmlFor="body" error={state.errors?.body}>
        <Textarea id="body" name="body" maxLength={5000} />
      </Field>
      {state.message && <Notice tone="danger">{state.message}</Notice>}
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send reply"}</Button>
    </form>
  );
}
