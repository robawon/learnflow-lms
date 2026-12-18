import { redirect } from "next/navigation";
import AppShell from "@/components/ui/AppShell";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Profile } from "@/lib/types";

// Layout for every page under /instructor: fetches instructor profile and unread notification count from Express.
export default async function InstructorLayout({ children }: { children: React.ReactNode }) {
  const token = await getServerAccessToken();
  if (!token) {
    redirect("/login?error=" + encodeURIComponent("Instructor session cookie was not received by the server. Please sign in again."));
  }

  const [profile, notifRes] = await Promise.all([
    serverApiFetch<Profile>("/me", { token }),
    serverApiFetch<{ unread: number }>("/me/notifications/count", { token }).catch(() => ({
      unread: 0,
    })),
  ]);

  return (
    <AppShell
      roleLabel="Instructor"
      userName={profile.full_name}
      avatarUrl={profile.avatar_signed_url}
      links={[
        { href: "/instructor", label: "My courses", exact: true },
        { href: "/instructor/courses/new", label: "New course" },
        { href: "/notifications", label: "Notifications", badge: notifRes.unread },
      ]}
    >
      {children}
    </AppShell>
  );
}
