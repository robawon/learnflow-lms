import { redirect } from "next/navigation";
import AppShell from "@/components/ui/AppShell";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Profile } from "@/lib/types";

// Layout for every page under /admin: fetches admin profile and pending instructor application count from the backend.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [profile, countRes] = await Promise.all([
    serverApiFetch<Profile>("/me", { token }),
    serverApiFetch<{ pending: number }>("/admin/instructor-applications/count", { token }).catch(() => ({
      pending: 0,
    })),
  ]);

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
      ]}
    >
      {children}
    </AppShell>
  );
}
