import type { Metadata, Viewport } from "next";
import "@fontsource-variable/noto-sans";
import "@fontsource-variable/noto-sans-devanagari";
import "@fontsource-variable/noto-sans-telugu";
import "@fontsource-variable/bricolage-grotesque";
import "./globals.css";
import { brand } from "@/lib/brand";
import { getLocale } from "@/lib/i18n-server";

export const metadata: Metadata = {
  metadataBase: new URL(brand.siteUrl),
  title: { default: `${brand.name} — Compare and apply for home loans in India`, template: `%s | ${brand.name}` },
  description:
    "Estimate EMI and eligibility, compare home loan offers on the same assumptions, and apply through one guided, trackable application.",
  openGraph: { type: "website", locale: "en_IN", siteName: brand.name },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#0e2240", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale === "en" ? "en-IN" : `${locale}-IN`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
