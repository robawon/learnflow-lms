import { redirect } from "next/navigation";
import AppShell from "@/components/ui/AppShell";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetch } from "@/lib/api/server";

// Layout for the Department Head portal (/department-head).
export default async function DepartmentHeadLayout({ children }: { children: React.ReactNode }) {
  const token = await getServerAccessToken();
  if (!token) {
    redirect("/login?error=" + encodeURIComponent("Session cookie was not received. Please sign in again."));
  }

  const profileResult = await getOrEnsureServerProfile(token);
  if (profileResult.missing) {
    return <ProfileSetupState autoAttempt={false} initialMessage={profileResult.error} />;
  }
  if (!profileResult.profile) {
    redirect(`/login?error=${encodeURIComponent(profileResult.error ?? "Could not load your profile.")}`);
  }
  const profile = profileResult.profile;

  if (profile.status === "suspended") redirect("/suspended");
  if (profile.status === "rejected") redirect("/login?error=" + encodeURIComponent("Your account is inactive."));
  if (profile.role !== "department_head" && profile.role !== "admin") {
    redirect("/dashboard");
  }

  const notifRes = await serverApiFetch<{ unread: number }>("/me/notifications/count", { token }).catch(() => ({
    unread: 0,
  }));

  return (
    <AppShell
      roleLabel="Department Head"
      userName={profile.full_name}
      userEmail={profile.contact_email ?? profile.email}
      userRole={profile.role}
      avatarUrl={profile.avatar_signed_url}
      links={[
        { href: "/department-head", label: "Overview", exact: true },
        { href: "/department-head/courses", label: "Courses & Assignments" },
        { href: "/department-head/account-requests", label: "Account requests" },
        { href: "/notifications", label: "Notifications", badge: notifRes.unread },
        { href: "/profile", label: "Profile" },
      ]}
    >
      {children}
    </AppShell>
  );
}
