import Link from "next/link";
import { LandingEditor } from "@/components/admin/seo/LandingEditor";
import { brand } from "@/lib/brand";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "New landing page" };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default async function NewLandingPage({ searchParams }: { searchParams: Promise<{ keyword?: string }> }) {
  await requireStaff(["super_admin", "seo_manager"]);
  const keyword = ((await searchParams).keyword ?? "").slice(0, 100);
  return (
    <div className="space-y-4">
      <p className="text-sm"><Link href="/admin/seo/landing">← Landing pages</Link></p>
      <h2 className="text-2xl">New keyword landing page</h2>
      <LandingEditor
        id={null}
        siteUrl={brand.siteUrl}
        initial={{
          focusKeyword: keyword,
          slug: "",
          title: cap(keyword),
          description: "",
          heading: cap(keyword),
          intro: "",
          body: "",
          faqs: "",
          ctaLabel: "",
          ctaHref: "",
          published: false,
        }}
      />
    </div>
  );
}
