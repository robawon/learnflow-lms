import Link from "next/link";
import { redirect } from "next/navigation";
import AdminUsersClient from "@/components/lms/AdminUsersClient";
import { AdminLiveCards } from "@/components/dashboard/LiveCards";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import PageHeader from "@/components/ui/PageHeader";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import {
  getOrEnsureServerProfile,
  getServerAccessToken,
  serverApiFetch,
  serverApiFetchPaginated,
} from "@/lib/api/server";
import type { PaginationMeta, Profile } from "@/lib/types";

const EMPTY_META: PaginationMeta = { page: 1, pageSize: 20, total: 0, totalPages: 1 };

// Admin user management: loads users from Express /admin/users with graceful error handling and hands off to AdminUsersClient.
export default async function AdminUsers({
  searchParams,
}: {
  searchParams: { msg?: string; error?: string; q?: string; role?: string; status?: string; page?: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const profileResult = await getOrEnsureServerProfile(token);
  if (profileResult.missing) {
    return <ProfileSetupState autoAttempt={false} initialMessage={profileResult.error} />;
  }
  if (!profileResult.profile) {
    redirect(`/login?error=${encodeURIComponent(profileResult.error ?? "Could not load your admin profile.")}`);
  }
  const me = profileResult.profile;

  const page = Math.max(1, Number(searchParams.page ?? "1") || 1);
  const q = searchParams.q?.trim() ?? "";
  const role = searchParams.role?.trim() ?? "";
  const status = searchParams.status?.trim() ?? "";

  const params = new URLSearchParams({
    page: String(page),
    pageSize: "20",
  });
  if (q) params.set("q", q);
  if (role) params.set("role", role);
  if (status) params.set("status", status);

  let users: Profile[] = [];
  let meta: PaginationMeta = EMPTY_META;
  let loadError: string | undefined;

  const [usersAttempt, pendingCount] = await Promise.all([
    serverApiFetchPaginated<Profile>(`/admin/users?${params.toString()}`, { token })
      .then((res) => ({ ok: true as const, res }))
      .catch((err) => ({
        ok: false as const,
        message: err instanceof Error ? err.message : "Could not load users from the server.",
      })),
    serverApiFetch<{ pending: number }>("/admin/instructor-applications/count", { token }).catch(() => ({
      pending: 0,
    })),
  ]);

  if (usersAttempt.ok) {
    users = usersAttempt.res.data;
    meta = usersAttempt.res.meta ?? EMPTY_META;
  } else {
    loadError = usersAttempt.message;
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="User Accounts & Permissions"
        subtitle="Review platform accounts, approve instructor privileges, and manage system access."
        action={
          pendingCount.pending > 0 ? (
            <Link href="/admin/applications">
              <GlowButton variant="accent" size="sm">
                <span>
                  Review {pendingCount.pending} Pending Instructor{pendingCount.pending === 1 ? "" : "s"}
                </span>
              </GlowButton>
            </Link>
          ) : undefined
        }
      />

      <Flash msg={searchParams.msg} error={searchParams.error} />

      <AdminLiveCards />

      <AdminUsersClient
        initialUsers={users}
        initialMeta={meta}
        initialError={loadError}
        initialQuery={q}
        initialRole={role}
        initialStatus={status}
        currentUserId={me.id}
      />
    </div>
  );
}
