import { redirect } from "next/navigation";
import AppShell from "@/components/ui/AppShell";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetch } from "@/lib/api/server";

// Layout for every page under /admin: fetches admin profile and unread notifications count.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const token = await getServerAccessToken();
  if (!token) {
    redirect("/login?error=" + encodeURIComponent("Admin session cookie was not received by the server. Please sign in again."));
  }

  const profileResult = await getOrEnsureServerProfile(token);
  if (profileResult.missing) {
    return <ProfileSetupState autoAttempt={false} initialMessage={profileResult.error} />;
  }
  if (!profileResult.profile) {
    redirect(`/login?error=${encodeURIComponent(profileResult.error ?? "Could not load your admin profile.")}`);
  }
  const profile = profileResult.profile;

  if (profile.status === "suspended") redirect("/suspended");
  if (profile.status === "pending") redirect("/login?status=pending");
  if (profile.status === "rejected") redirect("/login?error=" + encodeURIComponent("Your account is inactive."));

  const notifRes = await serverApiFetch<{ unread: number }>("/me/notifications/count", { token }).catch(() => ({
    unread: 0,
  }));

  return (
    <AppShell
      roleLabel="Administrator"
      userName={profile.full_name}
      userEmail={profile.email}
      userRole={profile.role}
      avatarUrl={profile.avatar_signed_url}
      links={[
        { href: "/admin", label: "Users", exact: true },
        { href: "/admin/account-requests", label: "Account requests" },
        { href: "/admin/departments", label: "Departments" },
        { href: "/admin/courses", label: "Courses" },
        { href: "/admin/audit-log", label: "Audit log" },
        { href: "/admin/moderation", label: "Moderation" },
        { href: "/notifications", label: "Notifications", badge: notifRes.unread },
        { href: "/admin/settings", label: "Settings" },
      ]}
    >
      {children}
    </AppShell>
  );
}
