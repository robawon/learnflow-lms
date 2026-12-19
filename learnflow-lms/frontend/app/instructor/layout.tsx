import { redirect } from "next/navigation";
import AppShell from "@/components/ui/AppShell";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetch } from "@/lib/api/server";

// Layout for every page under /instructor: fetches instructor profile and unread notification count from Express.
export default async function InstructorLayout({ children }: { children: React.ReactNode }) {
  const token = await getServerAccessToken();
  if (!token) {
    redirect("/login?error=" + encodeURIComponent("Instructor session cookie was not received by the server. Please sign in again."));
  }

  const profileResult = await getOrEnsureServerProfile(token);
  if (profileResult.missing) {
    return <ProfileSetupState autoAttempt={false} initialMessage={profileResult.error} />;
  }
  if (!profileResult.profile) {
    redirect(`/login?error=${encodeURIComponent(profileResult.error ?? "Could not load your instructor profile.")}`);
  }
  const profile = profileResult.profile;

  if (profile.status === "suspended") redirect("/suspended");
  if (profile.status === "pending") redirect("/login?status=pending");
  if (profile.status === "rejected") redirect("/rejected");

  const notifRes = await serverApiFetch<{ unread: number }>("/me/notifications/count", { token }).catch(() => ({
    unread: 0,
  }));

  return (
    <AppShell
      roleLabel="Instructor"
      userName={profile.full_name}
      userEmail={profile.email}
      userRole={profile.role}
      avatarUrl={profile.avatar_signed_url}
      links={[
        { href: "/instructor", label: "My courses", exact: true },
        { href: "/instructor/courses/new", label: "New course" },
        { href: "/notifications", label: "Notifications", badge: notifRes.unread },
        { href: "/instructor/settings", label: "Settings" },
      ]}
    >
      {children}
    </AppShell>
  );
}
