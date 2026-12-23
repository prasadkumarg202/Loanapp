"use client";
import { useRef, useState } from "react";

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** From/to dates with one-click presets; submits the surrounding GET form. */
export function DateRange({ from, to }: { from?: string; to?: string }) {
  const [f, setF] = useState(from ?? "");
  const [t, setT] = useState(to ?? "");
  const ref = useRef<HTMLDivElement>(null);
  const today = new Date();
  const presets: [string, () => [string, string]][] = [
    ["Today", () => [iso(today), iso(today)]],
    ["Last 7 days", () => [iso(new Date(today.getTime() - 6 * 864e5)), iso(today)]],
    ["Last 30 days", () => [iso(new Date(today.getTime() - 29 * 864e5)), iso(today)]],
    ["This month", () => [iso(new Date(today.getFullYear(), today.getMonth(), 1)), iso(today)]],
    ["Last month", () => [iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)), iso(new Date(today.getFullYear(), today.getMonth(), 0))]],
    ["All time", () => ["", ""]],
  ];
  const apply = (a: string, b: string) => {
    setF(a);
    setT(b);
    requestAnimationFrame(() => ref.current?.closest("form")?.requestSubmit());
  };
  return (
    <div ref={ref} className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm"><span className="mb-1 block font-semibold">From</span>
          <input type="date" name="from" value={f} onChange={(e) => setF(e.target.value)} className="h-9 rounded-md border border-line-strong px-2" />
        </label>
        <label className="text-sm"><span className="mb-1 block font-semibold">To</span>
          <input type="date" name="to" value={t} onChange={(e) => setT(e.target.value)} className="h-9 rounded-md border border-line-strong px-2" />
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Date presets">
        {presets.map(([label, fn]) => {
          const [a, b] = fn();
          return (
            <button key={label} type="button" aria-pressed={f === a && t === b} onClick={() => apply(a, b)}
              className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-soft hover:border-blue hover:text-blue aria-pressed:border-blue aria-pressed:bg-sky aria-pressed:text-blue-dark">
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
