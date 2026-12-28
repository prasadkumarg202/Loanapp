"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState } from "react";
import type { SeoState } from "@/app/actions/seo";
import { Badge, Button, Notice, cn } from "@/components/ui";
import { analyzeSeo, type SeoInput } from "@/lib/seo-score";

const TABS = [
  { href: "/admin/seo", label: "Pages" },
  { href: "/admin/seo/landing", label: "Keyword landing pages" },
  { href: "/admin/seo/keywords", label: "Keywords" },
  { href: "/admin/seo/indexing", label: "Indexing" },
  { href: "/admin/seo/settings", label: "Site settings" },
];

export function SeoNav() {
  const path = usePathname();
  return (
    <nav aria-label="SEO sections" className="flex flex-wrap gap-1 border-b border-line">
      {TABS.map((t) => {
        const active = t.href === "/admin/seo" ? path === "/admin/seo" || path.startsWith("/admin/seo/edit") : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm no-underline hover:no-underline", active ? "border-blue font-semibold text-ink" : "border-transparent text-muted hover:text-ink")}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Form with an inline result message; keeps what was typed (edit forms shouldn't reset). */
export function SeoForm({
  action,
  submitLabel,
  children,
  className,
  variant = "primary",
  confirm,
}: {
  action: (s: SeoState, f: FormData) => Promise<SeoState>;
  submitLabel: string;
  children?: React.ReactNode;
  className?: string;
  variant?: "primary" | "outline" | "danger" | "blue";
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState<SeoState, FormData>(action, {});
  return (
    <form action={formAction} className={cn("space-y-4", className)} onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={variant} disabled={pending}>{pending ? "Working…" : submitLabel}</Button>
      </div>
      {state.message && <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice>}
    </form>
  );
}

export function scoreTone(score: number): "success" | "warn" | "danger" {
  return score >= 80 ? "success" : score >= 50 ? "warn" : "danger";
}

export function ScoreBadge({ score }: { score: number }) {
  return <Badge tone={scoreTone(score)}>{score}/100</Badge>;
}

export function ScorePanel({ input }: { input: SeoInput }) {
  const { score, checks } = analyzeSeo(input);
  const icon = { pass: "✓", warn: "!", fail: "✕" } as const;
  const color = { pass: "text-teal-text", warn: "text-amber", fail: "text-red" } as const;
  return (
    <div className="rounded-lg border border-line bg-paper p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-lg font-semibold">SEO check</p>
        <ScoreBadge score={score} />
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {checks.map((c) => (
          <li key={c.id} className="flex gap-2">
            <span aria-hidden className={cn("w-4 shrink-0 text-center font-bold", color[c.status])}>{icon[c.status]}</span>
            <span>
              <span className="sr-only">{c.status === "pass" ? "Passed: " : c.status === "warn" ? "Improve: " : "Problem: "}</span>
              {c.label}
              {c.hint && <span className="block text-muted">{c.hint}</span>}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">These are on-page basics. Ranking also depends on useful content, links from other sites, speed and competition.</p>
    </div>
  );
}

/** Approximates how the page could look as a Google result (Google may rewrite titles and snippets). */
export function SearchPreview({ url, title, description }: { url: string; title: string; description: string }) {
  const t = title.length > 60 ? `${title.slice(0, 59)}…` : title;
  const d = description.length > 160 ? `${description.slice(0, 159)}…` : description;
  return (
    <div className="rounded-lg border border-line bg-paper p-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Search result preview</p>
      <p className="truncate text-xs text-ink-soft">{url}</p>
      <p className="mt-1 text-lg leading-snug text-[#1a0dab]">{t || "Page title"}</p>
      <p className="mt-1 text-sm text-ink-soft">{d || "Add a description to control what appears here."}</p>
    </div>
  );
}

/** Counter shown under text inputs. */
export function Count({ value, ideal }: { value: string; ideal: [number, number] }) {
  const n = value.trim().length;
  const tone = n === 0 ? "text-muted" : n < ideal[0] || n > ideal[1] ? "text-amber" : "text-teal-text";
  return <span className={cn("text-xs", tone)}>{n} characters (ideal {ideal[0]}–{ideal[1]})</span>;
}

/** Submit button that asks for confirmation first (for irreversible actions). */
export function ConfirmSubmit({ label, confirm, variant = "danger" }: { label: string; confirm: string; variant?: "danger" | "ghost" | "outline" }) {
  return (
    <Button type="submit" size="sm" variant={variant} onClick={(e) => { if (!window.confirm(confirm)) e.preventDefault(); }}>
      {label}
    </Button>
  );
}
