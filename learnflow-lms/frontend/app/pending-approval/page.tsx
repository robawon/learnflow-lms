import { redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import Logo from "@/components/ui/Logo";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import ThemeToggle from "@/components/ui/ThemeToggle";
import PendingApprovalPanel from "@/components/lms/PendingApprovalPanel";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { InstructorApplication } from "@/lib/types";

// Pending approval gate page shown to instructor applicants waiting for administrator verification.
export default async function PendingApprovalPage() {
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
  if (profile.status === "rejected") redirect("/rejected");
  if (profile.status === "suspended") redirect("/suspended");

  let appData: { latest: InstructorApplication | null; history: InstructorApplication[] } = {
    latest: null,
    history: [],
  };
  let appError: string | undefined;
  try {
    const res = await serverApiFetch<{ latest?: InstructorApplication | null; history?: InstructorApplication[] }>(
      "/me/instructor-application",
      { token }
    );
    appData = {
      latest: res?.latest ?? null,
      history: Array.isArray(res?.history) ? res.history : [],
    };
  } catch (err) {
    appError =
      err instanceof Error
        ? err.message
        : "Could not load your instructor application details. Ensure Supabase SQL migrations 05-06 have been run.";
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
          <span className="inline-block rounded-full bg-warning-subtle px-3 py-1 text-xs font-bold uppercase tracking-wider text-warning">
            Application Under Review
          </span>
          <h1 className="font-serif text-3xl font-bold text-main">
            Waiting for administrator approval
          </h1>
          <p className="text-sm text-muted">
            Your instructor application has been received. You will unlock course authoring and grading as soon as an administrator approves your account.
          </p>
        </div>

        <Flash error={appError} />

        <PendingApprovalPanel
          profile={profile}
          initialLatest={appData.latest}
          history={appData.history}
        />
      </main>
    </div>
  );
}
