"use client";
import Link from "next/link";
import { useActionState } from "react";
import { loginAction, type LoginState } from "@/app/actions/auth";
import { Button, Field, Input, Notice } from "@/components/ui";

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function LoginForm({ next, googleEnabled = false, linking = false }: { next: string; googleEnabled?: boolean; linking?: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, { step: "phone" });
  if (state.step === "phone") {
    return (
      <div className="space-y-6">
      {googleEnabled && (
        <>
          <a
            href={`/api/auth/google/start?next=${encodeURIComponent(next)}`}
            className="flex h-12 w-full items-center justify-center gap-3 rounded-md border border-line-strong bg-paper font-semibold text-ink no-underline hover:border-ink hover:bg-canvas hover:no-underline"
          >
            <GoogleLogo />
            Continue with Google
          </a>
          <div className="flex items-center gap-3 text-xs text-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />or use your mobile number<span className="h-px flex-1 bg-line" />
          </div>
        </>
      )}
      <form action={action} className="space-y-5" noValidate>
        <input type="hidden" name="next" value={next} />
        {linking && <input type="hidden" name="mode" value="link" />}
        <Field label="Mobile number" htmlFor="phone" error={state.error} hint="We'll text you a 6-digit code.">
          <div className="flex">
            <span className="flex items-center rounded-l-md border border-r-0 border-line-strong bg-canvas px-3 text-sm text-muted">+91</span>
            <Input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} defaultValue={state.phone?.replace(/^\+91/, "")} aria-invalid={!!state.error} aria-describedby={state.error ? "phone-error" : "phone-hint"} className="rounded-l-none" required autoFocus />
          </div>
        </Field>
        <Button type="submit" name="intent" value="send" size="lg" className="w-full" disabled={pending}>{pending ? "Sending…" : "Send code"}</Button>
        <p className="text-xs text-muted">By continuing you agree to our <Link href="/terms">terms</Link> and <Link href="/privacy-policy">privacy policy</Link>.</p>
      </form>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="phone" value={state.phone} />
      {linking && <input type="hidden" name="mode" value="link" />}
      <p className="text-sm text-ink-soft">Code sent to <strong className="num">{state.phone.replace(/^\+91/, "+91 ")}</strong>.</p>
      {state.resent && !state.error && <Notice tone="success">A new code is on its way.</Notice>}
      {state.devCode && (
        <Notice tone="warn" title="Development mode">Your code is <strong className="num">{state.devCode}</strong>. This is shown only because OTP_DEV_ECHO is on; it is never shown in production.</Notice>
      )}
      <Field label="6-digit code" htmlFor="code" error={state.error}>
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} className="num text-center text-2xl tracking-[0.4em]" aria-invalid={!!state.error} aria-describedby={state.error ? "code-error" : undefined} required autoFocus />
      </Field>
      <Button type="submit" name="intent" value="verify" size="lg" className="w-full" disabled={pending}>{pending ? "Checking…" : linking ? "Verify and add number" : "Verify and sign in"}</Button>
      <div className="flex justify-between text-sm">
        <Button type="submit" name="intent" value="resend" variant="link" size="sm" disabled={pending}>Send a new code</Button>
        <a href={`/login?next=${encodeURIComponent(next)}`}>Use a different number</a>
      </div>
    </form>
  );
}
