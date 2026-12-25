import { requirePlan } from "@/lib/auth";
import { PageTitle, Panel } from "@/components/ui";
import { ProfileForm } from "./forms";

export default async function SettingsPage() {
  const profile = await requirePlan();

  return (
    <>
      <PageTitle>Settings</PageTitle>
      <div className="grid max-w-3xl gap-6">
        <Panel title="Profile">
          <ProfileForm profile={profile} />
        </Panel>
      </div>
    </>
  );
}
