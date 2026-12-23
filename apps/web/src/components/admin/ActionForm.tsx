"use client";
import { useActionState, useEffect, useRef } from "react";
import type { AdminState } from "@/app/actions/admin";
import { Button, Notice, cn } from "@/components/ui";

/** Small form wrapper for staff actions: shows the result inline and resets on success. */
export function ActionForm({
  action,
  submitLabel,
  variant = "primary",
  className,
  children,
  confirm,
}: {
  action: (s: AdminState, f: FormData) => Promise<AdminState>;
  submitLabel: string;
  variant?: "primary" | "outline" | "danger" | "blue";
  className?: string;
  children?: React.ReactNode;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState<AdminState, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  return (
    <form
      ref={ref}
      action={formAction}
      className={cn("space-y-3", className)}
      onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
    >
      {children}
      <Button type="submit" size="sm" variant={variant} disabled={pending}>{pending ? "Working…" : submitLabel}</Button>
      {state.message && <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice>}
    </form>
  );
}
