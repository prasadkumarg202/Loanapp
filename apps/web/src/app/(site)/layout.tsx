import { headers } from "next/headers";
import { ContactBanner } from "@/components/site/ContactBanner";
import { ContactBand, FloatingWhatsApp } from "@/components/site/ContactWidgets";
import { SeoExtras } from "@/components/site/SeoExtras";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const path = (await headers()).get("x-pathname") ?? "";
  // Keep forms and private pages uncluttered: no contact band there, and no floating button over form buttons.
  const quiet = /^\/(login|apply|account)(\/|$)/.test(path);
  return (
    <>
      <ContactBanner />
      <SiteHeader />
      <main id="main">
        {children}
        <SeoExtras path={path} />
        {!quiet && path !== "/contact" && <ContactBand />}
      </main>
      <SiteFooter />
      {!quiet && <FloatingWhatsApp />}
    </>
  );
}
