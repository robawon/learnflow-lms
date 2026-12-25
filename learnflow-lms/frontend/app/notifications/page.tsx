import { redirect } from "next/navigation";
import NotificationsList from "@/components/lms/NotificationsList";
import AppShell, { type NavItem } from "@/components/ui/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import type { AppNotification, Profile } from "@/lib/types";

// Builds sidebar navigation links appropriate for the viewer's role.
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

// Shared Notifications Inbox page for Students, Instructors, and Admins.
export default async function NotificationsPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [profile, listRes] = await Promise.all([
    serverApiFetch<Profile>("/me", { token }),
    serverApiFetchPaginated<AppNotification, { unreadCount?: number }>(
      "/me/notifications?page=1&pageSize=30",
      { token }
    ),
  ]);

  let pendingApps = 0;
  if (profile.role === "admin") {
    const appCount = await serverApiFetch<{ pending: number }>("/admin/instructor-applications/count", {
      token,
    }).catch(() => ({ pending: 0 }));
    pendingApps = appCount.pending;
  }

  const unreadCount = listRes.meta?.unreadCount ?? 0;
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
      links={navForRole(profile.role, unreadCount, pendingApps)}
    >
      <div className="space-y-6 animate-fade-in-up">
        <PageHeader
          title="Notifications"
          subtitle="Course announcements, graded assignments, enrollment approvals, and updates."
        />
        <NotificationsList initialItems={listRes.data} initialUnreadCount={unreadCount} />
      </div>
    </AppShell>
  );
}
