"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui";

export interface HeroSlide {
  key: string;
  /** Short name for the selector buttons, e.g. "Personal". */
  tab: string;
  title: string;
  /** Part of the title shown in the accent colour (must appear in title). */
  highlight?: string;
  lead: string;
  href: string;
  linkLabel: string;
}

const INTERVAL_MS = 10_000;

/** Title with its highlight words wrapped in the accent colour. */
export function HeroTitle({ title, highlight }: { title: string; highlight?: string }) {
  const i = highlight ? title.indexOf(highlight) : -1;
  if (!highlight || i < 0) return <>{title}</>;
  return (
    <>
      {title.slice(0, i)}
      <span className="hero-accent">{highlight}</span>
      {title.slice(i + highlight.length)}
    </>
  );
}
const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (cb: () => void) => {
  const m = window.matchMedia(REDUCED);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/**
 * Home hero heading that cycles through loan types every 10 seconds.
 * Accessible carousel pattern: rotation pauses on hover and keyboard focus,
 * a visible Pause/Play control stops it, and it never auto-rotates for
 * visitors who prefer reduced motion. The first slide is server-rendered, so
 * search engines see the home-loan heading.
 */
export function HeroRotator({ slides }: { slides: HeroSlide[] }) {
  const [index, setIndex] = useState(0);
  // null = follow the visitor's motion setting; true/false = they pressed Play/Pause.
  const [choice, setChoice] = useState<boolean | null>(null);
  const reduced = useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => false);
  const playing = choice ?? !reduced;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [userChanged, setUserChanged] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const rotating = playing && !hovered && !focused && slides.length > 1;
  useEffect(() => {
    if (!rotating) return;
    const id = window.setTimeout(() => setIndex((i) => (i + 1) % slides.length), INTERVAL_MS);
    return () => window.clearTimeout(id);
  }, [rotating, index, slides.length]);

  const go = useCallback((i: number) => {
    setIndex(i);
    setUserChanged(true);
  }, []);

  const s = slides[index] ?? slides[0]!;
  return (
    <div
      ref={rootRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!rootRef.current?.contains(e.relatedTarget as Node | null)) setFocused(false); }}
    >
      {/* Announce changes only when the visitor picked a slide, never during auto-rotation. */}
      <div aria-live={userChanged && !rotating ? "polite" : "off"} aria-atomic="true">
        <h1 key={`h-${s.key}`} className="rise-in max-w-[16ch] text-4xl font-bold md:text-[3.4rem] md:leading-[1.05]">
          <HeroTitle title={s.title} highlight={s.highlight} />
        </h1>
        <p key={`p-${s.key}`} className="rise-in rise-in-delay-1 mt-5 max-w-[52ch] text-lg text-[#DCE5F5]">{s.lead}</p>
        <p key={`l-${s.key}`} className="rise-in rise-in-delay-2 mt-3 max-w-[52ch]"><Link href={s.href} className="hero-link">{s.linkLabel}</Link></p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Loan types">
        {slides.map((sl, i) => (
          <button
            key={sl.key}
            type="button"
            onClick={() => go(i)}
            aria-pressed={i === index}
            className={cn(
              "relative overflow-hidden rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
              i === index ? "border-white bg-white text-ink" : "border-white/35 bg-white/5 text-white/90 hover:border-white/70 hover:bg-white/10",
            )}
          >
            {sl.tab}
            {i === index && rotating && (
              <span key={`bar-${index}`} aria-hidden="true" className="hero-progress absolute inset-x-0 bottom-0 h-0.5 bg-ink/40" />
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setChoice(!playing)}
          className="ml-1 rounded-full px-2 py-1 text-xs text-white/80 underline-offset-2 hover:text-white hover:underline"
        >
          {playing ? "Pause" : "Play"}
          <span className="sr-only"> the changing headline</span>
        </button>
      </div>
    </div>
  );
}
