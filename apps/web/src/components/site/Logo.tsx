import { brand } from "@/lib/brand";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-display text-xl font-bold tracking-tight text-ink ${className}`}>
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <path d="M3 12.5 13 4l10 8.5" fill="none" stroke="#2251C9" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="6.5" y="14" width="13" height="2.6" rx="1.3" fill="#0E2240" />
        <rect x="6.5" y="18.7" width="8.5" height="2.6" rx="1.3" fill="#0E8F7E" />
      </svg>
      {brand.name}
    </span>
  );
}
