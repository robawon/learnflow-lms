import Link from "next/link";
import Flash from "@/components/ui/Flash";
import PageHeader from "@/components/ui/PageHeader";
import GlowButton from "@/components/ui/GlowButton";
import StatusBadge from "@/components/ui/StatusBadge";
import { AdminLiveCards } from "@/components/dashboard/LiveCards";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import { formatDay } from "@/lib/utils";
import type { Profile } from "@/lib/types";
import { setUserRole, setUserStatus } from "@/modules/lms/actions/admin";

// Admin user management: loads users from Express /admin/users with search, filters, pagination, and role/status controls.
export default async function AdminUsers({
  searchParams,
}: {
  searchParams: { msg?: string; error?: string; q?: string; role?: string; status?: string; page?: string };
}) {
  const token = await getServerAccessToken();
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

  const [me, usersRes, pendingCount] = await Promise.all([
    serverApiFetch<Profile>("/me", { token }),
    serverApiFetchPaginated<Profile>(`/admin/users?${params.toString()}`, { token }),
    serverApiFetch<{ pending: number }>("/admin/instructor-applications/count", { token }).catch(() => ({
      pending: 0,
    })),
  ]);

  const users = usersRes.data;
  const meta = usersRes.meta;

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="User Accounts & Permissions"
        subtitle="Review platform accounts, approve instructor privileges, and manage system access."
        action={
          pendingCount.pending > 0 ? (
            <Link href="/admin/applications">
              <GlowButton variant="accent" size="sm">
                <span>Review {pendingCount.pending} Pending Instructor{pendingCount.pending === 1 ? "" : "s"}</span>
              </GlowButton>
            </Link>
          ) : undefined
        }
      />

      <Flash msg={searchParams.msg} error={searchParams.error} />

      <AdminLiveCards />

      <form className="card grid gap-3 sm:grid-cols-12 items-end">
        <label className="sm:col-span-5 text-xs font-semibold uppercase tracking-wider text-muted">
          Search
          <input
            name="q"
            defaultValue={q}
            placeholder="Name or email..."
            className="input mt-1 text-sm"
          />
        </label>
        <label className="sm:col-span-3 text-xs font-semibold uppercase tracking-wider text-muted">
          Role
          <select name="role" defaultValue={role} className="input mt-1 text-sm">
            <option value="">All roles</option>
            <option value="student">Student</option>
            <option value="instructor">Instructor</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label className="sm:col-span-2 text-xs font-semibold uppercase tracking-wider text-muted">
          Status
          <select name="status" defaultValue={status} className="input mt-1 text-sm">
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </select>
        </label>
        <div className="sm:col-span-2 flex gap-2">
          <button type="submit" className="btn w-full text-sm">
            Filter
          </button>
        </div>
      </form>

      <div className="rounded-3xl border border-border bg-surface shadow-sm overflow-hidden">
        <div className="p-5 border-b border-border bg-surface-2/40 flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Matching Accounts ({meta.total})
          </p>
        </div>

        <div className="divide-y divide-border">
          {users.map((u) => {
            const initials =
              u.full_name
                .split(" ")
                .map((n) => n[0])
                .filter(Boolean)
                .slice(0, 2)
                .join("")
                .toUpperCase() || "U";

            const isCurrent = u.id === me.id;

            return (
              <div
                key={u.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 transition hover:bg-surface-2/50"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-accent font-semibold text-white shadow-sm">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-main truncate flex items-center gap-2">
                      <span>{u.full_name}</span>
                      {isCurrent && (
                        <span className="rounded-full bg-primary-subtle px-2 py-0.5 text-[10px] font-bold text-primary">
                          You
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted truncate mt-0.5">
                      {u.email} &middot; Joined {formatDay(u.created_at)}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                        Role:
                      </span>
                      <span className="rounded-md bg-surface-2 px-2 py-0.5 text-xs font-semibold text-main border border-border">
                        {u.role}
                      </span>
                      <StatusBadge status={u.status} size="sm" />
                      {u.requested_role === "instructor" && u.status !== "active" && (
                        <Link
                          href="/admin/applications"
                          className="text-[11px] font-semibold text-primary hover:underline"
                        >
                          View instructor application &rarr;
                        </Link>
                      )}
                    </div>
                  </div>
                </div>

                {!isCurrent && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 sm:pt-0">
                    <form action={setUserRole} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={u.id} />
                      <select
                        name="role"
                        defaultValue={u.role}
                        className="input h-9 text-xs w-32 py-1"
                      >
                        <option value="student">Student</option>
                        <option value="instructor">Instructor</option>
                        <option value="admin">Admin</option>
                      </select>
                      <GlowButton variant="ghost" size="sm">
                        Save Role
                      </GlowButton>
                    </form>

                    <form action={setUserStatus}>
                      <input type="hidden" name="id" value={u.id} />
                      <input
                        type="hidden"
                        name="status"
                        value={u.status === "suspended" ? "active" : "suspended"}
                      />
                      <button
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          u.status === "suspended"
                            ? "bg-success-subtle text-success border border-success/30 hover:bg-success hover:text-white"
                            : "bg-danger-subtle text-danger border border-danger/30 hover:bg-danger hover:text-white"
                        }`}
                      >
                        {u.status === "suspended" ? "Reactivate" : "Suspend"}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
          {users.length === 0 && (
            <p className="p-6 text-sm text-muted">No users match your search criteria.</p>
          )}
        </div>
      </div>

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted">
          <span>
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            {meta.page > 1 && (
              <Link
                href={`/admin?${new URLSearchParams({
                  ...(q ? { q } : {}),
                  ...(role ? { role } : {}),
                  ...(status ? { status } : {}),
                  page: String(meta.page - 1),
                }).toString()}`}
                className="btn-ghost text-xs"
              >
                &larr; Previous
              </Link>
            )}
            {meta.page < meta.totalPages && (
              <Link
                href={`/admin?${new URLSearchParams({
                  ...(q ? { q } : {}),
                  ...(role ? { role } : {}),
                  ...(status ? { status } : {}),
                  page: String(meta.page + 1),
                }).toString()}`}
                className="btn-ghost text-xs"
              >
                Next &rarr;
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
