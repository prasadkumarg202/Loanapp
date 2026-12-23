import { Phone } from "lucide-react";
import { brand } from "@/lib/brand";
import { Container } from "@/components/ui";

export function ContactBanner() {
  if (!brand.supportPhone) return null;
  const digits = brand.supportPhone.replace(/[^\d+]/g, "");
  const tel = digits.startsWith("+") ? digits : `+91${digits}`;
  return (
    <div className="bg-ink text-paper">
      <Container className="flex min-h-9 items-center justify-center gap-2 py-1.5 text-sm">
        <Phone size={14} aria-hidden="true" />
        <span>Please contact us:</span>
        <a href={`tel:${tel}`} className="num font-semibold text-paper underline-offset-2 hover:underline">
          {brand.supportPhone}
        </a>
      </Container>
    </div>
  );
}
