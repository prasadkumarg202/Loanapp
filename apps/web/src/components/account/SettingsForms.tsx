"use client";
import { useActionState } from "react";
import { deletionRequestAction, preferencesAction, profileAction, type FormState } from "@/app/actions/account";
import { Button, Field, Input, Notice, Select } from "@/components/ui";

export function ProfileForm({ d }: { d: { fullName: string; email: string; language: string } }) {
  const [state, action, pending] = useActionState<FormState, FormData>(profileAction, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Name" htmlFor="fullName" error={state.errors?.fullName}><Input id="fullName" name="fullName" defaultValue={d.fullName} autoComplete="name" /></Field>
      <Field label="Email" htmlFor="email" error={state.errors?.email}><Input id="email" name="email" type="email" defaultValue={d.email} autoComplete="email" /></Field>
      <Field label="Language for messages" htmlFor="language">
        <Select id="language" name="language" defaultValue={d.language}><option value="en">English</option><option value="hi">हिन्दी</option><option value="te">తెలుగు</option></Select>
      </Field>
      {state.message && <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button>
    </form>
  );
}

export function PreferencesForm({ d }: { d: { sms: boolean; email: boolean; whatsapp: boolean; draft_reminders: boolean } }) {
  const [state, action, pending] = useActionState<FormState, FormData>(preferencesAction, {});
  const rows: [string, string, string, boolean][] = [
    ["sms", "SMS", "Application updates and document requests.", d.sms],
    ["email", "Email", "The same updates, by email. We never include amounts or ID numbers.", d.email],
    ["whatsapp", "WhatsApp", "Only if you opt in. Not yet active; your choice is saved for when it is.", d.whatsapp],
    ["draftReminders", "Reminders about unfinished applications", "At most once a week, only while a draft is open.", d.draft_reminders],
  ];
  return (
    <form action={action} className="space-y-4">
      <ul className="divide-y divide-line rounded-lg border border-line">
        {rows.map(([name, label, hint, on]) => (
          <li key={name} className="px-4 py-3">
            <label className="flex items-start gap-3">
              <input type="checkbox" name={name} defaultChecked={on} className="mt-1 h-4 w-4 accent-blue" />
              <span><span className="block font-semibold">{label}</span><span className="block text-sm text-muted">{hint}</span></span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">Login codes are always sent by SMS, whatever you choose here.</p>
      {state.message && <Notice tone="success">{state.message}</Notice>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save preferences"}</Button>
    </form>
  );
}

export function DeletionForm({ pending: alreadyRequested }: { pending: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(deletionRequestAction, {});
  if (alreadyRequested || state.ok) return <Notice tone="info">Your deletion request is being processed. We&apos;ll confirm by SMS once it&apos;s done.</Notice>;
  return (
    <form action={action} className="space-y-3">
      <Field label="Type DELETE to confirm" htmlFor="confirm" error={state.errors?.confirm}>
        <Input id="confirm" name="confirm" autoComplete="off" className="max-w-[200px]" />
      </Field>
      <Button type="submit" variant="danger" disabled={pending}>{pending ? "Sending…" : "Request account deletion"}</Button>
    </form>
  );
}
