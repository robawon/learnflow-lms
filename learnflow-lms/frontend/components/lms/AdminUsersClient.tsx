"use client";

import { useState } from "react";
import Link from "next/link";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch, apiFetchPaginated } from "@/lib/api/client";
import { formatDay } from "@/lib/utils";
import type { PaginationMeta, Profile } from "@/lib/types";

const PAGE_SIZE_OPTIONS = [25, 50, 100, 250, 500];

// Admin user accounts client view: filters, page-size selector, retries, and updates role/status via Express REST API.
export default function AdminUsersClient({
  initialUsers,
  initialMeta,
  initialError,
  initialQuery,
  initialRole,
  initialStatus,
  currentUserId,
  dashboardTotalUsers,
}: {
  initialUsers: Profile[];
  initialMeta: PaginationMeta;
  initialError?: string;
  initialQuery: string;
  initialRole: string;
  initialStatus: string;
  currentUserId: string;
  dashboardTotalUsers?: number;
}) {
  const [users, setUsers] = useState<Profile[]>(initialUsers);
  const [meta, setMeta] = useState<PaginationMeta>(initialMeta);
  const [pageSize, setPageSize] = useState<number>(initialMeta.pageSize || 100);
  const [q, setQ] = useState(initialQuery);
  const [role, setRole] = useState(initialRole);
  const [status, setStatus] = useState(initialStatus);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, Profile["role"]>>(() =>
    Object.fromEntries(initialUsers.map((u) => [u.id, u.role]))
  );
  const [loading, setLoading] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(initialError);

  const hasFilters = Boolean(q.trim() || role || status);
  const missingFromList =
    !hasFilters &&
    typeof dashboardTotalUsers === "number" &&
    dashboardTotalUsers > meta.total;

  // Builds clean query string omitting empty filter parameters so Zod enum validation always passes.
  function buildQuery(
    nextPage: number,
    nextSize: number,
    nextQ: string,
    nextRole: string,
    nextStatus: string
  ) {
    const params = new URLSearchParams({
      page: String(nextPage),
      pageSize: String(nextSize),
    });
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextRole) params.set("role", nextRole);
    if (nextStatus) params.set("status", nextStatus);
    return params.toString();
  }

  // Loads users from GET /api/v1/admin/users and syncs local role drafts.
  async function loadUsers(
    nextPage = 1,
    nextSize = pageSize,
    nextQ = q,
    nextRole = role,
    nextStatus = status
  ) {
    setLoading(true);
    setError(undefined);
    try {
      const res = await apiFetchPaginated<Profile>(
        `/admin/users?${buildQuery(nextPage, nextSize, nextQ, nextRole, nextStatus)}`
      );
      setUsers(res.data);
      setMeta(res.meta);
      setRoleDrafts(Object.fromEntries(res.data.map((u) => [u.id, u.role])));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users.");
    } finally {
      setLoading(false);
    }
  }

  // Submits search and role/status filter form.
  async function handleFilter(e: React.FormEvent) {
    e.preventDefault();
    setMsg(undefined);
    await loadUsers(1, pageSize, q, role, status);
  }

  // Resets all filters and reloads page 1.
  async function handleResetFilters() {
    setQ("");
    setRole("");
    setStatus("");
    setMsg(undefined);
    await loadUsers(1, pageSize, "", "", "");
  }

  // Updates page size and immediately reloads from page 1.
  async function handlePageSizeChange(nextSize: number) {
    setPageSize(nextSize);
    setMsg(undefined);
    await loadUsers(1, nextSize, q, role, status);
  }

  // Updates a user's role through PATCH /api/v1/admin/users/:id/role.
  async function handleSaveRole(user: Profile) {
    const nextRole = roleDrafts[user.id] ?? user.role;
    setBusyUserId(user.id);
    setMsg(undefined);
    setError(undefined);
    try {
      const updated = await apiFetch<Profile>(`/admin/users/${user.id}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role: nextRole }),
      });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, ...updated } : u)));
      setMsg(`Updated ${user.full_name}'s role to ${nextRole}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update user role.");
    } finally {
      setBusyUserId(null);
    }
  }

  // Suspends or reactivates a user account through PATCH /api/v1/admin/users/:id/status.
  async function handleToggleStatus(user: Profile) {
    const nextStatus = user.status === "suspended" ? "active" : "suspended";
    setBusyUserId(user.id);
    setMsg(undefined);
    setError(undefined);
    try {
      const updated = await apiFetch<Profile>(`/admin/users/${user.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, ...updated } : u)));
      setMsg(
        nextStatus === "suspended"
          ? `Suspended ${user.full_name}.`
          : `Reactivated ${user.full_name}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update account status.");
    } finally {
      setBusyUserId(null);
    }
  }

  const startIdx = meta.total === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
  const endIdx = Math.min(meta.total, (meta.page - 1) * meta.pageSize + users.length);

  return (
    <div className="space-y-4">
      <Flash msg={msg} error={error} />

      {missingFromList && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-warning/40 bg-warning-subtle/60 px-5 py-3.5 text-sm text-main">
          <p>
            Showing <strong className="tabular-nums">{meta.total}</strong> of{" "}
            <strong className="tabular-nums">{dashboardTotalUsers}</strong> registered accounts. Run{" "}
            <span className="font-mono text-xs font-semibold">supabase/13_complete_admin_courses_switcher_fix.sql</span>{" "}
            once in Supabase SQL Editor to backfill any missing profiles and permanently unlock the full admin list.
          </p>
          <button
            type="button"
            onClick={() => loadUsers(1, pageSize)}
            disabled={loading}
            className="btn-ghost shrink-0 text-xs py-1.5 px-3.5"
          >
            Refresh
          </button>
        </div>
      )}

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-danger/30 bg-danger-subtle px-5 py-3.5 text-sm text-danger">
          <span>Could not load the latest users list. Check your connection and try again.</span>
          <button
            type="button"
            onClick={() => loadUsers(meta.page, pageSize)}
            disabled={loading}
            className="btn-ghost shrink-0 text-xs py-1.5 px-3.5"
          >
            {loading ? "Retrying..." : "Retry"}
          </button>
        </div>
      )}

      {/* Bento Users Directory Card */}
      <div className="overflow-hidden rounded-[24px] border border-border bg-surface shadow-sm">
        {/* Top Toolbar */}
        <div className="border-b border-border/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-sans text-lg font-bold text-main">User Accounts</h2>
              <p className="text-xs text-muted tabular-nums">
                Showing {startIdx}–{endIdx} of {meta.total} account{meta.total === 1 ? "" : "s"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-muted">
                <span>Rows</span>
                <select
                  value={pageSize}
                  onChange={(e) => handlePageSizeChange(Number(e.target.value))}
                  disabled={loading}
                  className="rounded-full border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-main focus:border-primary focus:outline-none"
                  aria-label="Users per page"
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>

              {hasFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  disabled={loading}
                  className="rounded-full border border-border bg-bg px-3.5 py-1.5 text-xs font-semibold text-primary transition hover:border-primary/40"
                >
                  Clear filters
                </button>
              )}

              <button
                type="button"
                onClick={() => loadUsers(meta.page, pageSize)}
                disabled={loading}
                className="btn-ghost py-1.5 px-4 text-xs"
              >
                {loading ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>

          <form onSubmit={handleFilter} className="grid gap-2.5 sm:grid-cols-12 items-center">
            <div className="relative sm:col-span-5">
              <svg
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="M21 21l-4.3-4.3" />
              </svg>
              <input
                name="q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name or email..."
                aria-label="Search users"
                className="w-full rounded-full border border-border bg-bg py-2 pl-10 pr-4 text-sm text-main placeholder-muted/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <select
              name="role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              aria-label="Filter by role"
              className="sm:col-span-3 rounded-full border border-border bg-bg px-4 py-2 text-sm text-main focus:border-primary focus:outline-none"
            >
              <option value="">All roles</option>
              <option value="student">Student</option>
              <option value="instructor">Instructor</option>
              <option value="admin">Admin</option>
            </select>

            <select
              name="status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              aria-label="Filter by status"
              className="sm:col-span-2 rounded-full border border-border bg-bg px-4 py-2 text-sm text-main focus:border-primary focus:outline-none"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
            </select>

            <button
              type="submit"
              disabled={loading}
              className="btn sm:col-span-2 w-full py-2 text-sm"
            >
              {loading ? "Loading..." : "Apply"}
            </button>
          </form>
        </div>

        {/* Clean Rows */}
        <div className="divide-y divide-border/70">
          {users.map((u) => {
            const initials =
              (u.full_name || "U")
                .split(" ")
                .map((n) => n[0])
                .filter(Boolean)
                .slice(0, 2)
                .join("")
                .toUpperCase() || "U";

            const isCurrent = u.id === currentUserId;
            const isBusy = busyUserId === u.id;

            return (
              <div
                key={u.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-5 py-4 transition hover:bg-surface-2/40"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm text-main truncate">
                        {u.full_name || "Unnamed user"}
                      </p>
                      {isCurrent && (
                        <span className="text-[11px] font-semibold text-primary">You</span>
                      )}
                      <span className="text-xs text-muted capitalize">&middot; {u.role}</span>
                      <StatusBadge status={u.status} size="sm" />
                    </div>
                    <p className="text-xs text-muted truncate mt-0.5 tabular-nums">
                      {u.email ?? "No email"} &middot; Joined {u.created_at ? formatDay(u.created_at) : "—"}
                    </p>
                    {u.requested_role === "instructor" && u.status !== "active" && (
                      <Link
                        href="/admin/applications"
                        className="mt-1 inline-block text-xs font-semibold text-primary hover:underline"
                      >
                        Review instructor application &rarr;
                      </Link>
                    )}
                  </div>
                </div>

                {!isCurrent && (
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <select
                      value={roleDrafts[u.id] ?? u.role}
                      onChange={(e) =>
                        setRoleDrafts((prev) => ({
                          ...prev,
                          [u.id]: e.target.value as Profile["role"],
                        }))
                      }
                      disabled={isBusy}
                      className="rounded-full border border-border bg-bg px-3.5 py-1.5 text-xs font-medium text-main focus:border-primary focus:outline-none"
                      aria-label={`Select role for ${u.full_name}`}
                    >
                      <option value="student">Student</option>
                      <option value="instructor">Instructor</option>
                      <option value="admin">Admin</option>
                    </select>

                    <GlowButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleSaveRole(u)}
                    >
                      {isBusy ? "Saving..." : "Save Role"}
                    </GlowButton>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleStatus(u)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                        u.status === "suspended"
                          ? "bg-success-subtle text-success border border-success/30 hover:bg-success hover:text-white"
                          : "bg-danger-subtle text-danger border border-danger/30 hover:bg-danger hover:text-white"
                      }`}
                    >
                      {isBusy ? "Updating..." : u.status === "suspended" ? "Reactivate" : "Suspend"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {!loading && users.length === 0 && (
            <p className="p-8 text-center text-sm text-muted">
              {error
                ? "Unable to display users right now."
                : "No users match your search criteria."}
            </p>
          )}
        </div>
      </div>

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between px-1 text-sm text-muted">
          <span className="tabular-nums">
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            {meta.page > 1 && (
              <button
                type="button"
                disabled={loading}
                onClick={() => loadUsers(meta.page - 1, pageSize)}
                className="btn-ghost text-xs py-1.5 px-4"
              >
                &larr; Previous
              </button>
            )}
            {meta.page < meta.totalPages && (
              <button
                type="button"
                disabled={loading}
                onClick={() => loadUsers(meta.page + 1, pageSize)}
                className="btn-ghost text-xs py-1.5 px-4"
              >
                Next &rarr;
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
