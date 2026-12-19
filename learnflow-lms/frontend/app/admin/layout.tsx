import { redirect } from "next/navigation";
import AppShell from "@/components/ui/AppShell";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Profile } from "@/lib/types";

// Layout for every page under /admin: fetches admin profile, pending applications count, and unread notifications count.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const token = await getServerAccessToken();
  if (!token) {
    redirect("/login?error=" + encodeURIComponent("Admin session cookie was not received by the server. Please sign in again."));
  }

  let profile: Profile;
  let countRes = { pending: 0 };
  let notifRes = { unread: 0 };
  try {
    const [fetchedProfile, fetchedCount, fetchedNotif] = await Promise.all([
      serverApiFetch<Profile>("/me", { token }),
      serverApiFetch<{ pending: number }>("/admin/instructor-applications/count", { token }).catch(() => ({
        pending: 0,
      })),
      serverApiFetch<{ unread: number }>("/me/notifications/count", { token }).catch(() => ({
        unread: 0,
      })),
    ]);
    profile = fetchedProfile;
    countRes = fetchedCount;
    notifRes = fetchedNotif;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not load your admin profile.";
    redirect(`/login?error=${encodeURIComponent(message)}`);
  }

  if (profile.status === "suspended") redirect("/suspended");
  if (profile.status === "pending") redirect("/login?status=pending");
  if (profile.status === "rejected") redirect("/rejected");

  return (
    <AppShell
      roleLabel="Administrator"
      userName={profile.full_name}
      avatarUrl={profile.avatar_signed_url}
      links={[
        { href: "/admin", label: "Users", exact: true },
        {
          href: "/admin/applications",
          label: "Instructor applications",
          badge: countRes.pending,
        },
        { href: "/admin/courses", label: "Courses" },
        { href: "/admin/moderation", label: "Moderation" },
        { href: "/notifications", label: "Notifications", badge: notifRes.unread },
      ]}
    >
      {children}
    </AppShell>
  );
}
