import { redirect } from "next/navigation";
import Logo from "@/components/ui/Logo";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { getOrEnsureServerProfile, getServerAccessToken } from "@/lib/api/server";

// Suspended account gate page: informs suspended users to contact an administrator.
export default async function SuspendedPage() {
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
  if (profile.status === "rejected") redirect("/rejected");

  return (
    <div className="min-h-screen bg-bg text-main">
      <header className="border-b border-border bg-surface/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-8">
          <Logo />
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-16 sm:px-8">
        <div className="rounded-3xl border border-danger/30 bg-surface p-8 shadow-sm text-center space-y-4">
          <span className="inline-block rounded-full bg-danger-subtle px-3 py-1 text-xs font-bold uppercase tracking-wider text-danger">
            Account Suspended
          </span>
          <h1 className="font-serif text-2xl font-bold text-main">
            Account suspended, contact the administrator
          </h1>
          <p className="text-sm text-muted leading-relaxed">
            Your access to LearnFlow has been temporarily suspended. If you believe this is a mistake, please contact your institution&apos;s LearnFlow administrator.
          </p>
          <div className="pt-2">
            <form action="/auth/signout" method="post">
              <button className="rounded-full border border-border bg-surface-2 px-5 py-2.5 text-sm font-semibold text-main hover:border-danger hover:text-danger transition">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
