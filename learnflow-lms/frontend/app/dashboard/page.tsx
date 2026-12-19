import { redirect } from "next/navigation";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Profile } from "@/lib/types";

// Router page: looks up the logged-in user's status and role via the Express backend
// and routes to the right status gate or role portal (/student, /instructor, /admin).
export default async function DashboardRouter() {
  const token = await getServerAccessToken();
  if (!token) {
    redirect("/login?error=" + encodeURIComponent("Your session cookie was not received by the server. Please sign in again."));
  }

  let profile: Profile;
  try {
    profile = await serverApiFetch<Profile>("/me", { token });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not load your profile from the backend API.";
    redirect(`/login?error=${encodeURIComponent(message)}`);
  }

  if (profile.status === "suspended") redirect("/suspended");
  if (profile.status === "pending") redirect("/login?status=pending");
  if (profile.status === "rejected") redirect("/rejected");

  redirect(`/${profile.role ?? "student"}`);
}
