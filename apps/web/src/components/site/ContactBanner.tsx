import { Phone } from "lucide-react";
import { brand } from "@/lib/brand";

const MESSAGES = (phone: string) => [
  `Want a loan? Contact us: ${phone}`,
  "Home, plot, farm land, personal and MSME business loans",
  `Talk to us before you apply: ${phone}`,
  "Compare lenders on the same numbers and apply once",
];

/**
 * Scrolling contact strip. The whole strip is one tap-to-call link named by its
 * own text (the loop's duplicate copy is hidden so it's read once).
 * Pauses on hover and keyboard focus, and stands still for visitors who have
 * reduced motion turned on.
 */
export function ContactBanner() {
  if (!brand.supportPhone) return null;
  const digits = brand.supportPhone.replace(/[^\d+]/g, "");
  const tel = digits.startsWith("+") ? digits : `+91${digits}`;
  const items = MESSAGES(brand.supportPhone);
  const run = (copy: number) =>
    items.map((m, i) => (
      <span key={`${copy}-${i}`} className="inline-flex items-center gap-2 px-6">
        <Phone size={14} aria-hidden="true" className="shrink-0 opacity-80" />
        <span className={i === 0 || i === 2 ? "font-semibold" : undefined}>{m}</span>
        <span className="pl-6 opacity-40" aria-hidden="true">•</span>
      </span>
    ));
  return (
    <aside aria-label="Contact us">
    <a
      href={`tel:${tel}`}
      className="ticker group block overflow-hidden bg-ink text-sm text-paper no-underline hover:no-underline focus-visible:outline-offset-[-3px]"
    >
      <div className="ticker-track flex w-max py-2 whitespace-nowrap">
        <div className="flex">{run(0)}</div>
        {/* Duplicate for a seamless loop; read only once. */}
        <div className="flex" aria-hidden="true">{run(1)}</div>
      </div>
      <div className="ticker-static hidden items-center justify-center gap-2 py-2">
        <Phone size={14} aria-hidden="true" />
        <span className="font-semibold">Want a loan? Contact us: {brand.supportPhone}</span>
      </div>
    </a>
    </aside>
  );
}
