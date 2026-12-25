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
import type { Department, PaginationMeta, Profile } from "@/lib/types";

const DEFAULT_PAGE_SIZE = 100;
const EMPTY_META: PaginationMeta = { page: 1, pageSize: DEFAULT_PAGE_SIZE, total: 0, totalPages: 1 };

interface AdminSummaryCounts {
  users_by_role?: { student?: number; instructor?: number; department_head?: number; admin?: number };
}

// Admin dashboard & user directory: loads users, departments, and live platform counts.
export default async function AdminUsers({
  searchParams,
}: {
  searchParams: { msg?: string; error?: string; q?: string; role?: string; status?: string; page?: string; pageSize?: string };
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
  const requestedSize = Number(searchParams.pageSize ?? String(DEFAULT_PAGE_SIZE)) || DEFAULT_PAGE_SIZE;
  const pageSize = Math.min(500, Math.max(10, requestedSize));
  const q = searchParams.q?.trim() ?? "";
  const role = searchParams.role?.trim() ?? "";
  const status = searchParams.status?.trim() ?? "";

  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (q) params.set("q", q);
  if (role) params.set("role", role);
  if (status) params.set("status", status);

  let users: Profile[] = [];
  let meta: PaginationMeta = EMPTY_META;
  let loadError: string | undefined;

  const [usersAttempt, departmentsRes, summaryRes] = await Promise.all([
    serverApiFetchPaginated<Profile>(`/admin/users?${params.toString()}`, { token })
      .then((res) => ({ ok: true as const, res }))
      .catch((err) => ({
        ok: false as const,
        message: err instanceof Error ? err.message : "Could not load users from the server.",
      })),
    serverApiFetchPaginated<Department>("/admin/departments?page=1&pageSize=200", { token }).catch(() => ({
      data: [] as Department[],
      meta: EMPTY_META,
    })),
    serverApiFetch<AdminSummaryCounts>("/dashboard/admin", { token }).catch(() => ({} as AdminSummaryCounts)),
  ]);

  if (usersAttempt.ok) {
    users = usersAttempt.res.data;
    meta = usersAttempt.res.meta ?? EMPTY_META;
  } else {
    loadError = usersAttempt.message;
  }

  const roles = summaryRes?.users_by_role;
  const dashboardTotalUsers = roles
    ? Number(roles.student ?? 0) +
      Number(roles.instructor ?? 0) +
      Number(roles.department_head ?? 0) +
      Number(roles.admin ?? 0)
    : undefined;

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Admin Dashboard"
        subtitle="Manage institutional accounts, departments, role assignments, and audit activity."
        action={
          <>
            <Link href="/admin/departments">
              <GlowButton variant="primary" size="sm">
                Departments
              </GlowButton>
            </Link>
            <Link href="/admin/audit-log">
              <GlowButton variant="ghost" size="sm">
                Audit log
              </GlowButton>
            </Link>
            <Link href="/admin/courses">
              <GlowButton variant="ghost" size="sm">
                Manage courses
              </GlowButton>
            </Link>
          </>
        }
      />

      <Flash msg={searchParams.msg} error={searchParams.error} />

      <AdminLiveCards pendingApplications={0} />

      <AdminUsersClient
        initialUsers={users}
        initialMeta={meta}
        initialError={loadError}
        initialQuery={q}
        initialRole={role}
        initialStatus={status}
        currentUserId={me.id}
        departments={departmentsRes.data}
        dashboardTotalUsers={dashboardTotalUsers}
      />
    </div>
  );
}
