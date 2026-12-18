import { redirect } from "next/navigation";
import Logo from "@/components/ui/Logo";
import ThemeToggle from "@/components/ui/ThemeToggle";
import ReapplyPanel from "@/components/lms/ReapplyPanel";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { InstructorApplication, Profile } from "@/lib/types";

// Rejected application gate page: displays review reason and allows submitting an updated application.
export default async function RejectedPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [profile, appData] = await Promise.all([
    serverApiFetch<Profile>("/me", { token }),
    serverApiFetch<{ latest: InstructorApplication | null; history: InstructorApplication[] }>(
      "/me/instructor-application",
      { token }
    ),
  ]);

  if (profile.status === "active") redirect("/dashboard");
  if (profile.status === "pending") redirect("/pending-approval");
  if (profile.status === "suspended") redirect("/suspended");

  return (
    <div className="min-h-screen bg-bg text-main">
      <header className="border-b border-border bg-surface/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-8">
          <Logo />
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-8 space-y-6">
        <div className="space-y-2">
          <span className="inline-block rounded-full bg-danger-subtle px-3 py-1 text-xs font-bold uppercase tracking-wider text-danger">
            Application Not Approved
          </span>
          <h1 className="font-serif text-3xl font-bold text-main">
            Instructor application declined
          </h1>
          <p className="text-sm text-muted">
            Review the feedback from our administration team below. You can update your credentials and reapply anytime.
          </p>
        </div>

        <ReapplyPanel latest={appData.latest} />
      </main>
    </div>
  );
}
