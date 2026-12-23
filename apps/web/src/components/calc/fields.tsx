"use client";
import { useId, useState } from "react";
import { cn } from "@/components/ui";

const grouping = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export function parseNum(s: string): number {
  const n = Number(s.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/**
 * Numeric field with Indian digit grouping, optional ₹ prefix, a range slider
 * and preset chips for quick entry.
 */
export function NumField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  prefix,
  suffix,
  presets,
  error,
  hint,
  decimals = false,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  prefix?: string;
  suffix?: string;
  presets?: { label: string; value: number }[];
  error?: string | null;
  hint?: string;
  decimals?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const display = draft ?? (Number.isFinite(value) ? grouping.format(value) : "");
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold text-ink">{label}</label>
        {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      </div>
      <div className="relative">
        {prefix ? <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">{prefix}</span> : null}
        <input
          id={id}
          inputMode={decimals ? "decimal" : "numeric"}
          value={display}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          onFocus={() => setDraft(Number.isFinite(value) ? String(value) : "")}
          onBlur={() => setDraft(null)}
          onChange={(e) => {
            const raw = e.target.value.replace(decimals ? /[^\d.]/g : /[^\d]/g, "");
            setDraft(raw);
            onChange(parseNum(raw));
          }}
          className={cn(
            "num block h-11 w-full rounded-md border border-line-strong bg-paper text-[17px] font-semibold text-ink focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25 aria-[invalid=true]:border-red",
            prefix ? "pl-7" : "pl-3",
            suffix ? "pr-14" : "pr-3",
          )}
        />
        {suffix ? <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">{suffix}</span> : null}
      </div>
      <input
        type="range"
        aria-label={`${label} slider`}
        min={min}
        max={max}
        step={step}
        value={Math.min(Math.max(value || min, min), max)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-blue"
      />
      {presets?.length ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${label} presets`}>
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => onChange(p.value)}
              aria-pressed={value === p.value}
              className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium text-ink-soft hover:border-blue hover:text-blue aria-pressed:border-blue aria-pressed:bg-sky aria-pressed:text-blue-dark"
            >
              {p.label}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <p id={`${id}-err`} className="text-sm text-red" role="alert">{error}</p> : null}
    </div>
  );
}

/** Two-part horizontal bar showing principal vs interest share. */
export function SplitBar({ principal, interest, labels }: { principal: number; interest: number; labels: [string, string] }) {
  const total = principal + interest || 1;
  const p = (principal / total) * 100;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full border border-line" role="img" aria-label={`${labels[0]} ${p.toFixed(0)}%, ${labels[1]} ${(100 - p).toFixed(0)}%`}>
        <div className="bg-ink" style={{ width: `${p}%` }} />
        <div className="bg-blue/45" style={{ width: `${100 - p}%` }} />
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-ink" />{labels[0]} {p.toFixed(0)}%</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-blue/45" />{labels[1]} {(100 - p).toFixed(0)}%</span>
      </div>
    </div>
  );
}

export function download(filename: string, content: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const TENURE_PRESETS = [10, 15, 20, 25, 30].map((y) => ({ label: `${y} yrs`, value: y }));
export const AMOUNT_PRESETS = [
  { label: "₹25 L", value: 2_500_000 },
  { label: "₹50 L", value: 5_000_000 },
  { label: "₹75 L", value: 7_500_000 },
  { label: "₹1 Cr", value: 10_000_000 },
];
