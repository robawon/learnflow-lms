import { redirect } from "next/navigation";
import AppShell from "@/components/ui/AppShell";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetch } from "@/lib/api/server";

// Layout for every page under /student: fetches student profile and unread notification count from Express.
export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const token = await getServerAccessToken();
  if (!token) {
    redirect("/login?error=" + encodeURIComponent("Student session cookie was not received by the server. Please sign in again."));
  }

  const profileResult = await getOrEnsureServerProfile(token);
  if (profileResult.missing) {
    return <ProfileSetupState autoAttempt={false} initialMessage={profileResult.error} />;
  }
  if (!profileResult.profile) {
    redirect(`/login?error=${encodeURIComponent(profileResult.error ?? "Could not load your student profile.")}`);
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
      roleLabel="Student"
      userName={profile.full_name}
      userEmail={profile.email}
      userRole={profile.role}
      avatarUrl={profile.avatar_signed_url}
      links={[
        { href: "/student", label: "Dashboard", exact: true },
        { href: "/student/courses", label: "My courses" },
        { href: "/student/assignments", label: "Assignments" },
        { href: "/student/grades", label: "Grades" },
        { href: "/student/groups", label: "Study groups" },
        { href: "/student/certificates", label: "Certificates" },
        { href: "/notifications", label: "Notifications", badge: notifRes.unread },
        { href: "/student/planner", label: "Study Planner", exact: true },
        { href: "/student/planner/new", label: "Plan a session" },
        { href: "/student/planner/methods", label: "Study methods" },
        { href: "/courses", label: "Course catalog" },
        { href: "/student/settings", label: "Settings" },
      ]}
    >
      {children}
    </AppShell>
  );
}
