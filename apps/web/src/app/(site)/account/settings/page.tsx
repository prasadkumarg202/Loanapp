import { PreferencesForm, ProfileForm } from "@/components/account/SettingsForms";
import { Panel } from "@/components/ui";
import { requireUser } from "@/server/auth/session";
import { getPreferences } from "@/server/customer/service";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser("/account/settings");
  const prefs = (await getPreferences(user)) ?? { sms: true, email: true, whatsapp: false, draft_reminders: false };
  return (
    <div className="space-y-8">
      <h1 className="text-3xl">Settings</h1>
      <Panel className="p-5">
        <h2 className="mb-1 text-xl">Profile</h2>
        <p className="mb-4 text-sm text-muted">Mobile number: <span className="num">{user.phone}</span>. To change it, contact support.</p>
        <ProfileForm d={{ fullName: user.fullName ?? "", email: user.email ?? "", language: user.preferredLanguage }} />
      </Panel>
      <Panel className="p-5">
        <h2 className="mb-4 text-xl">Notifications</h2>
        <PreferencesForm d={prefs} />
      </Panel>
    </div>
  );
}
