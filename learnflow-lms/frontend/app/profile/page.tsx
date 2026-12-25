import { redirect } from "next/navigation";
import ProfileEditor from "@/components/lms/ProfileEditor";
import AppShell, { type NavItem } from "@/components/ui/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Profile } from "@/lib/types";

// Builds sidebar navigation links appropriate for the signed-in user's role.
function navForRole(role: Profile["role"], unread: number, _pendingApps: number): NavItem[] {
  if (role === "admin") {
    return [
      { href: "/admin", label: "Users", exact: true },
      { href: "/admin/account-requests", label: "Account requests" },
      { href: "/admin/departments", label: "Departments" },
      { href: "/admin/courses", label: "Courses" },
      { href: "/admin/audit-log", label: "Audit log" },
      { href: "/admin/moderation", label: "Moderation" },
      { href: "/notifications", label: "Notifications", badge: unread },
      { href: "/admin/settings", label: "Settings" },
    ];
  }
  if (role === "department_head") {
    return [
      { href: "/department-head", label: "Overview", exact: true },
      { href: "/department-head/account-requests", label: "Account requests" },
      { href: "/notifications", label: "Notifications", badge: unread },
      { href: "/profile", label: "Profile" },
    ];
  }
  if (role === "instructor") {
    return [
      { href: "/instructor", label: "My courses", exact: true },
      { href: "/instructor/courses/new", label: "New course" },
      { href: "/notifications", label: "Notifications", badge: unread },
      { href: "/instructor/settings", label: "Settings" },
    ];
  }
  return [
    { href: "/student", label: "Dashboard", exact: true },
    { href: "/student/courses", label: "My courses" },
    { href: "/student/assignments", label: "Assignments" },
    { href: "/student/grades", label: "Grades" },
    { href: "/student/groups", label: "Study groups" },
    { href: "/student/certificates", label: "Certificates" },
    { href: "/notifications", label: "Notifications", badge: unread },
    { href: "/student/planner", label: "Study Planner", exact: true },
    { href: "/student/planner/new", label: "Plan a session" },
    { href: "/student/planner/methods", label: "Study methods" },
    { href: "/courses", label: "Course catalog" },
    { href: "/student/settings", label: "Settings" },
  ];
}

// Profile page wrapped in the shared AppShell so the notched sidebar and top utility bar appear consistently.
export default async function ProfilePage() {
  const token = await getServerAccessToken();
  if (!token) {
    redirect("/login?error=" + encodeURIComponent("Your session cookie was not received by the server. Please sign in again."));
  }

  const profileResult = await getOrEnsureServerProfile(token);
  if (profileResult.missing) {
    return <ProfileSetupState autoAttempt={false} initialMessage={profileResult.error} />;
  }
  if (!profileResult.profile) {
    redirect(`/login?error=${encodeURIComponent(profileResult.error ?? "Could not load your profile.")}`);
  }
  const profile = profileResult.profile;

  if (profile.status === "pending") redirect("/login?status=pending");
  if (profile.status === "rejected") redirect("/rejected");
  if (profile.status === "suspended") redirect("/suspended");

  const [notifRes, pendingRes] = await Promise.all([
    serverApiFetch<{ unread: number }>("/me/notifications/count", { token }).catch(() => ({ unread: 0 })),
    profile.role === "admin"
      ? serverApiFetch<{ pending: number }>("/admin/instructor-applications/count", { token }).catch(() => ({
          pending: 0,
        }))
      : Promise.resolve({ pending: 0 }),
  ]);

  const roleLabel =
    profile.role === "admin"
      ? "Administrator"
      : profile.role === "instructor"
      ? "Instructor"
      : "Student";

  return (
    <AppShell
      roleLabel={roleLabel}
      userName={profile.full_name}
      userEmail={profile.email}
      userRole={profile.role}
      avatarUrl={profile.avatar_signed_url}
      links={navForRole(profile.role, notifRes.unread, pendingRes.pending)}
    >
      <div className="space-y-6 animate-fade-in-up">
        <PageHeader
          title="Account & Profile"
          subtitle="Manage your personal information, profile photo, and security credentials."
        />
        <ProfileEditor initialProfile={profile} />
      </div>
    </AppShell>
  );
}
