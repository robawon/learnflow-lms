import { redirect } from "next/navigation";
import AppShell from "@/components/ui/AppShell";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Profile } from "@/lib/types";

// Layout for every page under /student: fetches student profile from the Express backend.
export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const profile = await serverApiFetch<Profile>("/me", { token });

  return (
    <AppShell
      roleLabel="Student"
      userName={profile.full_name}
      avatarUrl={profile.avatar_signed_url}
      links={[
        { href: "/student", label: "Dashboard", exact: true },
        { href: "/student/courses", label: "My courses" },
        { href: "/student/assignments", label: "Assignments" },
        { href: "/student/planner", label: "Study Planner", exact: true },
        { href: "/student/planner/new", label: "Plan a session" },
        { href: "/student/planner/methods", label: "Study methods" },
        { href: "/courses", label: "Course catalog" },
      ]}
    >
      {children}
    </AppShell>
  );
}
