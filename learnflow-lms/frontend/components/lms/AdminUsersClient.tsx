"use client";

import { useState } from "react";
import Link from "next/link";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch, apiFetchPaginated } from "@/lib/api/client";
import { formatDay } from "@/lib/utils";
import type { PaginationMeta, Profile } from "@/lib/types";

// Admin user accounts client view: filters, retries, and updates role/status via Express REST API without Server Actions.
export default function AdminUsersClient({
  initialUsers,
  initialMeta,
  initialError,
  initialQuery,
  initialRole,
  initialStatus,
  currentUserId,
}: {
  initialUsers: Profile[];
  initialMeta: PaginationMeta;
  initialError?: string;
  initialQuery: string;
  initialRole: string;
  initialStatus: string;
  currentUserId: string;
}) {
  const [users, setUsers] = useState<Profile[]>(initialUsers);
  const [meta, setMeta] = useState<PaginationMeta>(initialMeta);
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

  // Builds clean query string omitting empty filter parameters so Zod enum validation always passes.
  function buildQuery(nextPage: number, nextQ: string, nextRole: string, nextStatus: string) {
    const params = new URLSearchParams({
      page: String(nextPage),
      pageSize: "20",
    });
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextRole) params.set("role", nextRole);
    if (nextStatus) params.set("status", nextStatus);
    return params.toString();
  }

  // Loads users from GET /api/v1/admin/users and syncs local role drafts.
  async function loadUsers(nextPage = 1, nextQ = q, nextRole = role, nextStatus = status) {
    setLoading(true);
    setError(undefined);
    try {
      const res = await apiFetchPaginated<Profile>(
        `/admin/users?${buildQuery(nextPage, nextQ, nextRole, nextStatus)}`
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
    await loadUsers(1, q, role, status);
  }

  // Resets all filters and reloads page 1.
  async function handleResetFilters() {
    setQ("");
    setRole("");
    setStatus("");
    setMsg(undefined);
    await loadUsers(1, "", "", "");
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

  return (
    <div className="space-y-6">
      <Flash msg={msg} error={error} />

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger">
          <span>Could not load the latest users list. Check your connection and try again.</span>
          <button
            type="button"
            onClick={() => loadUsers(meta.page)}
            disabled={loading}
            className="btn-ghost shrink-0 text-xs"
          >
            {loading ? "Retrying..." : "Retry"}
          </button>
        </div>
      )}

      <form onSubmit={handleFilter} className="card grid gap-3 sm:grid-cols-12 items-end">
        <label className="sm:col-span-5 text-xs font-semibold uppercase tracking-wider text-muted">
          Search
          <input
            name="q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name or email..."
            className="input mt-1 text-sm"
          />
        </label>
        <label className="sm:col-span-3 text-xs font-semibold uppercase tracking-wider text-muted">
          Role
          <select
            name="role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="input mt-1 text-sm"
          >
            <option value="">All roles</option>
            <option value="student">Student</option>
            <option value="instructor">Instructor</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label className="sm:col-span-2 text-xs font-semibold uppercase tracking-wider text-muted">
          Status
          <select
            name="status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="input mt-1 text-sm"
          >
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </select>
        </label>
        <div className="sm:col-span-2 flex gap-2">
          <button type="submit" disabled={loading} className="btn w-full text-sm">
            {loading ? "Loading..." : "Filter"}
          </button>
        </div>
      </form>

      <div className="rounded-3xl border border-border bg-surface shadow-sm overflow-hidden">
        <div className="p-5 border-b border-border bg-surface-2/40 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Matching Accounts ({meta.total})
          </p>
          <div className="flex items-center gap-2">
            {(q || role || status) && (
              <button
                type="button"
                onClick={handleResetFilters}
                disabled={loading}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Clear filters
              </button>
            )}
            <button
              type="button"
              onClick={() => loadUsers(meta.page)}
              disabled={loading}
              className="btn-ghost text-xs"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <div className="divide-y divide-border">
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
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 transition hover:bg-surface-2/50"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 border border-primary/25 font-semibold text-primary shadow-sm">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-main truncate flex items-center gap-2">
                      <span>{u.full_name || "Unnamed user"}</span>
                      {isCurrent && (
                        <span className="rounded-full bg-primary-subtle px-2 py-0.5 text-[10px] font-bold text-primary">
                          You
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted truncate mt-0.5">
                      {u.email ?? "No email"} &middot; Joined {formatDay(u.created_at)}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                        Role:
                      </span>
                      <span className="rounded-md bg-surface-2 px-2 py-0.5 text-xs font-semibold text-main border border-border capitalize">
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
                    <div className="flex items-center gap-2">
                      <select
                        value={roleDrafts[u.id] ?? u.role}
                        onChange={(e) =>
                          setRoleDrafts((prev) => ({
                            ...prev,
                            [u.id]: e.target.value as Profile["role"],
                          }))
                        }
                        disabled={isBusy}
                        className="input h-9 text-xs w-32 py-1"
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
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleStatus(u)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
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
            <p className="p-6 text-sm text-muted">
              {error
                ? "Unable to display users right now."
                : "No users match your search criteria."}
            </p>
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
              <button
                type="button"
                disabled={loading}
                onClick={() => loadUsers(meta.page - 1)}
                className="btn-ghost text-xs"
              >
                &larr; Previous
              </button>
            )}
            {meta.page < meta.totalPages && (
              <button
                type="button"
                disabled={loading}
                onClick={() => loadUsers(meta.page + 1)}
                className="btn-ghost text-xs"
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
