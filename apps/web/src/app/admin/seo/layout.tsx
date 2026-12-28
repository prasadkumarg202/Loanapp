import { SeoNav } from "@/components/admin/seo/SeoParts";
import { requireStaff } from "@/server/auth/session";

export const metadata = { title: "SEO and indexing" };

export default async function SeoLayout({ children }: { children: React.ReactNode }) {
  await requireStaff(["super_admin", "seo_manager"]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">SEO and indexing</h1>
        <p className="mt-2 max-w-3xl text-muted">
          Control how every page appears in Google and other search engines, target new search keywords with landing pages, and tell search engines about changes. Everything here goes live immediately, with no developer or redeploy needed.
        </p>
      </div>
      <SeoNav />
      {children}
    </div>
  );
}
