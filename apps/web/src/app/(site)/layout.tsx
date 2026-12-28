import { headers } from "next/headers";
import { ContactBanner } from "@/components/site/ContactBanner";
import { SeoExtras } from "@/components/site/SeoExtras";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const path = (await headers()).get("x-pathname") ?? "";
  return (
    <>
      <ContactBanner />
      <SiteHeader />
      <main id="main">
        {children}
        <SeoExtras path={path} />
      </main>
      <SiteFooter />
    </>
  );
}
