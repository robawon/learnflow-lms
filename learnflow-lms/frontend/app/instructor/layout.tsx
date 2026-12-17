import { redirect } from "next/navigation";
import AppShell from "@/components/ui/AppShell";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Profile } from "@/lib/types";

// Layout for every page under /instructor: fetches instructor profile from the Express backend.
export default async function InstructorLayout({ children }: { children: React.ReactNode }) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const profile = await serverApiFetch<Profile>("/me", { token });

  return (
    <AppShell
      roleLabel="Instructor"
      userName={profile.full_name}
      avatarUrl={profile.avatar_signed_url}
      links={[
        { href: "/instructor", label: "My courses", exact: true },
        { href: "/instructor/courses/new", label: "New course" },
      ]}
    >
      {children}
    </AppShell>
  );
}
