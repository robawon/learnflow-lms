import Link from "next/link";
import { redirect } from "next/navigation";
import Logo from "@/components/ui/Logo";
import ThemeToggle from "@/components/ui/ThemeToggle";
import ProfileEditor from "@/components/lms/ProfileEditor";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Profile } from "@/lib/types";

// Profile page: lets authenticated active users manage their details, avatar, and password.
export default async function ProfilePage() {
  const token = await getServerAccessToken();
  if (!token) {
    redirect("/login?error=" + encodeURIComponent("Your session cookie was not received by the server. Please sign in again."));
  }

  let profile: Profile;
  try {
    profile = await serverApiFetch<Profile>("/me", { token });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not load your profile from the backend API.";
    redirect(`/login?error=${encodeURIComponent(message)}`);
  }

  if (profile.status === "pending") redirect("/login?status=pending");
  if (profile.status === "rejected") redirect("/rejected");
  if (profile.status === "suspended") redirect("/suspended");

  return (
    <div className="min-h-screen bg-bg text-main">
      <header className="border-b border-border bg-surface/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-8">
          <Logo />
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="text-xs font-semibold text-primary hover:underline">
              &larr; Back to portal
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-8 space-y-6">
        <div>
          <h1 className="font-serif text-3xl font-bold text-main">Account & Profile</h1>
          <p className="mt-1 text-sm text-muted">
            Manage your personal information, profile photo, and security credentials.
          </p>
        </div>

        <ProfileEditor initialProfile={profile} />
      </main>
    </div>
  );
}
