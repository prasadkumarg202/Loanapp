import { saveSettingsAction } from "@/app/actions/seo";
import { SeoForm } from "@/components/admin/seo/SeoParts";
import { Field, Input, Panel, Textarea } from "@/components/ui";
import { brand } from "@/lib/brand";
import { requireStaff } from "@/server/auth/session";
import { adminSeoOverview } from "@/server/seo/service";

export const metadata = { title: "SEO site settings" };

export default async function SeoSettingsPage() {
  const actor = await requireStaff(["super_admin", "seo_manager"]);
  const { settings: s } = await adminSeoOverview(actor);
  return (
    <Panel className="p-5">
      <SeoForm action={saveSettingsAction} submitLabel="Save site settings" className="max-w-3xl">
        <h2 className="text-xl">Site-wide defaults</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Site name" htmlFor="siteName" hint={`Default: ${brand.name}`}>
            <Input id="siteName" name="siteName" defaultValue={s.site_name ?? ""} maxLength={60} />
          </Field>
          <Field label="Title pattern" htmlFor="titleTemplate" hint={`%s is replaced by the page title. Default: %s | ${brand.name}`}>
            <Input id="titleTemplate" name="titleTemplate" defaultValue={s.title_template ?? ""} maxLength={80} placeholder={`%s | ${brand.name}`} />
          </Field>
        </div>
        <Field label="Default title (home page and pages without one)" htmlFor="defaultTitle">
          <Input id="defaultTitle" name="defaultTitle" defaultValue={s.default_title ?? ""} maxLength={120} />
        </Field>
        <Field label="Default description" htmlFor="defaultDescription">
          <Textarea id="defaultDescription" name="defaultDescription" defaultValue={s.default_description ?? ""} maxLength={320} rows={3} />
        </Field>
        <Field label="Default social share image" htmlFor="defaultOgImageUrl" hint="https:// link, 1200×630 pixels.">
          <Input id="defaultOgImageUrl" name="defaultOgImageUrl" defaultValue={s.default_og_image_url ?? ""} placeholder="https://…" />
        </Field>

        <h2 className="pt-4 text-xl">Search engine verification</h2>
        <Field label="Google Search Console" htmlFor="googleVerification" hint={'Paste the code or the whole tag, e.g. <meta name="google-site-verification" content="…">'}>
          <Input id="googleVerification" name="googleVerification" defaultValue={s.google_verification ?? ""} />
        </Field>
        <Field label="Bing Webmaster Tools" htmlFor="bingVerification" hint={'Paste the code or the whole <meta name="msvalidate.01" …> tag.'}>
          <Input id="bingVerification" name="bingVerification" defaultValue={s.bing_verification ?? ""} />
        </Field>

        <h2 className="pt-4 text-xl">Organisation (for Google’s knowledge panel data)</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Registered business name" htmlFor="organizationName">
            <Input id="organizationName" name="organizationName" defaultValue={s.organization_name ?? ""} maxLength={120} />
          </Field>
          <Field label="Logo URL" htmlFor="organizationLogoUrl" hint="https:// link to a square logo.">
            <Input id="organizationLogoUrl" name="organizationLogoUrl" defaultValue={s.organization_logo_url ?? ""} placeholder="https://…" />
          </Field>
        </div>

        <h2 className="pt-4 text-xl">Robots</h2>
        <Field label="Extra paths to block from crawlers" htmlFor="robotsDisallow" hint="One per line, e.g. /old-offers. Account, application, admin and login pages are always blocked.">
          <Textarea id="robotsDisallow" name="robotsDisallow" defaultValue={s.robots_disallow.join("\n")} rows={3} />
        </Field>
      </SeoForm>
    </Panel>
  );
}
