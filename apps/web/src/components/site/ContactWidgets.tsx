import Link from "next/link";
import { MessageCircle, Phone } from "lucide-react";
import { Container } from "@/components/ui";
import { brand, whatsappLink } from "@/lib/brand";

const MSG = "Hi, I'm interested in a loan.";

/**
 * WhatsApp button that stays in the corner while visitors scroll. It drifts
 * slowly and glows softly; both stop for visitors who prefer reduced motion.
 */
export function FloatingWhatsApp() {
  const href = whatsappLink(MSG);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="wa-float fixed right-4 bottom-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#128C4B] py-3 pr-5 pl-4 font-semibold text-white no-underline shadow-[0_8px_24px_-6px_rgb(18_140_75/0.6)] hover:bg-[#0E7A40] hover:no-underline md:right-6 md:bottom-6"
    >
      <MessageCircle size={22} aria-hidden="true" />
      <span>WhatsApp us</span>
      <span className="sr-only">: {brand.whatsapp}</span>
    </a>
  );
}

/** "Talk to us" band shown near the bottom of public pages. */
export function ContactBand() {
  const href = whatsappLink(MSG);
  if (!href) return null;
  const digits = brand.supportPhone.replace(/\D/g, "").slice(-10);
  return (
    <section aria-labelledby="contact-band" className="border-t border-line bg-[linear-gradient(120deg,#0e2240,#12345f)] text-white">
      <Container className="flex flex-col items-start justify-between gap-6 py-10 md:flex-row md:items-center">
        <div>
          <h2 id="contact-band" className="text-2xl text-white md:text-3xl">Want a loan? Talk to us.</h2>
          <p className="mt-2 max-w-[52ch] text-[#DCE5F5]">
            Home, plot, farm land, personal and MSME business loans. Ask us anything on WhatsApp or by phone at{" "}
            <span className="num font-semibold text-[#FBBF24]">{brand.whatsapp}</span>.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-2 rounded-md bg-[#FBBF24] px-6 font-semibold text-ink no-underline hover:bg-[#F59E0B] hover:no-underline">
            <MessageCircle size={18} aria-hidden="true" /> Chat on WhatsApp
          </a>
          <a href={`tel:+91${digits}`} className="inline-flex h-12 items-center gap-2 rounded-md border border-white/70 px-6 font-semibold text-white no-underline hover:border-white hover:bg-white/10 hover:no-underline">
            <Phone size={18} aria-hidden="true" /> Call {brand.supportPhone}
          </a>
          <Link href="/contact" className="inline-flex h-12 items-center px-2 text-[#9EC5FF] underline underline-offset-2 hover:text-white">More ways to reach us</Link>
        </div>
      </Container>
    </section>
  );
}
