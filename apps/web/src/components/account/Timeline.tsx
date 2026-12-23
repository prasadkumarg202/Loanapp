import { Check } from "lucide-react";
import { STATUS_META, TIMELINE, type ApplicationStatus } from "@/lib/domain";

const dt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const SOURCE = { customer: "You", platform: "Platform", staff: "Our team", lender: "Lender" } as Record<string, string>;

export function Timeline({ status, history }: { status: ApplicationStatus; history: { to_status: ApplicationStatus; source: string; note: string | null; created_at: Date }[] }) {
  const reached = new Set(history.map((h) => h.to_status));
  const decision = (["approved", "declined", "disbursed"] as const).find((s) => reached.has(s));
  const order = TIMELINE.map((t) => t.key);
  const currentIdx = (() => {
    const idx = order.indexOf(status);
    if (idx >= 0) return idx;
    // Statuses outside the main path map onto the nearest milestone already reached.
    return Math.max(...order.map((k, i) => (reached.has(k) ? i : -1)));
  })();
  return (
    <div className="grid gap-8 md:grid-cols-[1fr_1.2fr]">
      <ol className="space-y-0" aria-label="Progress">
        {TIMELINE.map((m, i) => {
          const done = i < currentIdx || (i === currentIdx && ["approved", "declined", "disbursed"].includes(status)) || (m.key === "approved" && !!decision);
          const current = i === currentIdx && !done;
          const label = m.key === "approved" && decision ? STATUS_META[decision].label : m.label;
          return (
            <li key={m.key} className="relative flex gap-3 pb-5 last:pb-0">
              {i < TIMELINE.length - 1 && <span aria-hidden className={`absolute top-6 left-[11px] h-[calc(100%-12px)] w-0.5 ${done ? "bg-teal" : "bg-line"}`} />}
              <span className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${done ? "border-teal bg-teal text-white" : current ? "border-blue bg-paper" : "border-line-strong bg-paper"}`}>
                {done ? <Check size={13} strokeWidth={3} /> : current ? <span className="h-2 w-2 rounded-full bg-blue" /> : null}
              </span>
              <span className={`text-sm ${current ? "font-semibold text-ink" : done ? "text-ink-soft" : "text-muted"}`}>
                {label}{current ? <span className="sr-only"> (current step)</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      <div>
        <h3 className="mb-3 text-base">Activity</h3>
        <ul className="divide-y divide-line rounded-lg border border-line text-sm">
          {[...history].reverse().map((h, i) => (
            <li key={i} className="px-4 py-3">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold">{STATUS_META[h.to_status]?.label ?? h.to_status}</span>
                <span className="num text-xs text-muted">{dt.format(h.created_at)}</span>
              </div>
              <p className="text-muted">{SOURCE[h.source] ?? h.source}{h.note ? `: ${h.note}` : ""}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
