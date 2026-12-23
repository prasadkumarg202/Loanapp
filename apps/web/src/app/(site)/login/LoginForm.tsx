"use client";
import Link from "next/link";
import { useActionState } from "react";
import { loginAction, type LoginState } from "@/app/actions/auth";
import { Button, Field, Input, Notice } from "@/components/ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, { step: "phone" });
  if (state.step === "phone") {
    return (
      <form action={action} className="space-y-5" noValidate>
        <input type="hidden" name="next" value={next} />
        <Field label="Mobile number" htmlFor="phone" error={state.error} hint="We'll text you a 6-digit code.">
          <div className="flex">
            <span className="flex items-center rounded-l-md border border-r-0 border-line-strong bg-canvas px-3 text-sm text-muted">+91</span>
            <Input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} defaultValue={state.phone?.replace(/^\+91/, "")} aria-invalid={!!state.error} aria-describedby={state.error ? "phone-error" : "phone-hint"} className="rounded-l-none" required autoFocus />
          </div>
        </Field>
        <Button type="submit" name="intent" value="send" size="lg" className="w-full" disabled={pending}>{pending ? "Sending…" : "Send code"}</Button>
        <p className="text-xs text-muted">By continuing you agree to our <Link href="/terms">terms</Link> and <Link href="/privacy-policy">privacy policy</Link>.</p>
      </form>
    );
  }
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="phone" value={state.phone} />
      <p className="text-sm text-ink-soft">Code sent to <strong className="num">{state.phone.replace(/^\+91/, "+91 ")}</strong>.</p>
      {state.resent && !state.error && <Notice tone="success">A new code is on its way.</Notice>}
      {state.devCode && (
        <Notice tone="warn" title="Development mode">Your code is <strong className="num">{state.devCode}</strong>. This is shown only because OTP_DEV_ECHO is on; it is never shown in production.</Notice>
      )}
      <Field label="6-digit code" htmlFor="code" error={state.error}>
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} className="num text-center text-2xl tracking-[0.4em]" aria-invalid={!!state.error} aria-describedby={state.error ? "code-error" : undefined} required autoFocus />
      </Field>
      <Button type="submit" name="intent" value="verify" size="lg" className="w-full" disabled={pending}>{pending ? "Checking…" : "Verify and sign in"}</Button>
      <div className="flex justify-between text-sm">
        <Button type="submit" name="intent" value="resend" variant="link" size="sm" disabled={pending}>Send a new code</Button>
        <a href={`/login?next=${encodeURIComponent(next)}`}>Use a different number</a>
      </div>
    </form>
  );
}
