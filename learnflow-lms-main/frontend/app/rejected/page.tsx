import { redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import Logo from "@/components/ui/Logo";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import ThemeToggle from "@/components/ui/ThemeToggle";
import ReapplyPanel from "@/components/lms/ReapplyPanel";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { InstructorApplication } from "@/lib/types";

// Rejected application gate page: displays review reason and allows submitting an updated application.
export default async function RejectedPage() {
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

  if (profile.status === "active") redirect("/dashboard");
  if (profile.status === "pending") redirect("/login?status=pending");
  if (profile.status === "suspended") redirect("/suspended");

  let latest: InstructorApplication | null = null;
  let appError: string | undefined;
  try {
    const res = await serverApiFetch<{ latest?: InstructorApplication | null }>(
      "/me/instructor-application",
      { token }
    );
    latest = res?.latest ?? null;
  } catch (err) {
    appError =
      err instanceof Error
        ? err.message
        : "Could not load your instructor application details.";
  }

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

        <Flash error={appError} />

        <ReapplyPanel latest={latest} />
      </main>
    </div>
  );
}
