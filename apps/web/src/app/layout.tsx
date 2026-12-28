import type { Metadata, Viewport } from "next";
import "@fontsource-variable/noto-sans";
import "@fontsource-variable/noto-sans-devanagari";
import "@fontsource-variable/noto-sans-telugu";
import "@fontsource-variable/bricolage-grotesque";
import "./globals.css";
import { brand } from "@/lib/brand";
import { getLocale } from "@/lib/i18n-server";
import { getSeoSettings } from "@/server/seo/service";

const DEFAULT_TITLE = `${brand.name} — Compare and apply for home loans in India`;
const DEFAULT_DESCRIPTION =
  "Estimate EMI and eligibility, compare home loan offers on the same assumptions, and apply through one guided, trackable application.";

/** Site-wide defaults; the SEO manager can change them in Admin → SEO and indexing. */
export async function generateMetadata(): Promise<Metadata> {
  const s = await getSeoSettings();
  const siteName = s.site_name || brand.name;
  const other: Record<string, string> = {};
  if (s.bing_verification) other["msvalidate.01"] = s.bing_verification;
  return {
    metadataBase: new URL(brand.siteUrl),
    applicationName: siteName,
    title: { default: s.default_title || DEFAULT_TITLE, template: s.title_template || `%s | ${siteName}` },
    description: s.default_description || DEFAULT_DESCRIPTION,
    openGraph: { type: "website", locale: "en_IN", siteName, ...(s.default_og_image_url ? { images: [{ url: s.default_og_image_url }] } : {}) },
    robots: { index: true, follow: true },
    verification: { ...(s.google_verification ? { google: s.google_verification } : {}), ...(Object.keys(other).length ? { other } : {}) },
  };
}

export const viewport: Viewport = { themeColor: "#0e2240", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale === "en" ? "en-IN" : `${locale}-IN`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
