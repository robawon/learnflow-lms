import { redirect } from "next/navigation";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { getOrEnsureServerProfile, getServerAccessToken } from "@/lib/api/server";

// Router page: looks up the logged-in user's status and role via the Express backend
// and routes to the right status gate or role portal (/student, /instructor, /department-head, /admin).
export default async function DashboardRouter() {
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

  if (profile.status === "suspended") redirect("/suspended");
  if (profile.status === "pending") redirect("/login?status=pending");
  if (profile.status === "rejected") {
    redirect("/login?error=" + encodeURIComponent("Your account is inactive. Contact your administrator."));
  }

  if (profile.role === "department_head") redirect("/department-head");
  redirect(`/${profile.role ?? "student"}`);
}
