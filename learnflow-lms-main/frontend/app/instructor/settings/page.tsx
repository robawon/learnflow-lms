import { redirect } from "next/navigation";
import SettingsPanel from "@/components/lms/SettingsPanel";
import PageHeader from "@/components/ui/PageHeader";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { getOrEnsureServerProfile, getServerAccessToken } from "@/lib/api/server";

// Instructor settings page: manages profile details, password, appearance, notifications link, and session.
export default async function InstructorSettingsPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const profileResult = await getOrEnsureServerProfile(token);
  if (profileResult.missing) {
    return <ProfileSetupState autoAttempt={false} initialMessage={profileResult.error} />;
  }
  if (!profileResult.profile) {
    redirect(`/login?error=${encodeURIComponent(profileResult.error ?? "Could not load your profile.")}`);
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Settings"
        subtitle="Manage your instructor profile, theme preference, password, and session."
      />
      <SettingsPanel profile={profileResult.profile} roleLabel="Instructor" dashboardHref="/instructor" />
    </div>
  );
}
