"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch, apiFetchPaginated } from "@/lib/api/client";
import type { AppNotification } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Interactive notification inbox client list: supports unread/all filter, mark single read, and mark all read.
export default function NotificationsList({
  initialItems,
  initialUnreadCount,
}: {
  initialItems: AppNotification[];
  initialUnreadCount: number;
}) {
  const router = useRouter();
  const [items, setItems] = useState<AppNotification[]>(initialItems);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Switches between All and Unread filters via Express GET /me/notifications.
  async function handleFilterChange(nextUnreadOnly: boolean) {
    setUnreadOnly(nextUnreadOnly);
    setError(null);
    try {
      const res = await apiFetchPaginated<AppNotification, { unreadCount?: number }>(
        `/me/notifications?page=1&pageSize=30&unreadOnly=${nextUnreadOnly}`
      );
      setItems(res.data);
      if (typeof res.meta?.unreadCount === "number") {
        setUnreadCount(res.meta.unreadCount);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load notifications");
    }
  }

  // Marks one notification as read via Express PATCH /me/notifications/:id/read.
  async function handleMarkRead(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch(`/me/notifications/${id}/read`, { method: "PATCH" });
      setItems((prev) =>
        unreadOnly ? prev.filter((n) => n.id !== id) : prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update notification");
    } finally {
      setBusyId(null);
    }
  }

  // Marks all unread notifications as read via Express POST /me/notifications/read-all.
  async function handleMarkAllRead() {
    setBusyAll(true);
    setError(null);
    try {
      await apiFetch("/me/notifications/read-all", { method: "POST" });
      setItems((prev) => (unreadOnly ? [] : prev.map((n) => ({ ...n, is_read: true }))));
      setUnreadCount(0);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark all notifications as read");
    } finally {
      setBusyAll(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleFilterChange(false)}
            className={!unreadOnly ? "btn text-xs" : "btn-ghost text-xs"}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => handleFilterChange(true)}
            className={unreadOnly ? "btn text-xs" : "btn-ghost text-xs"}
          >
            Unread ({unreadCount})
          </button>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            disabled={busyAll}
            onClick={handleMarkAllRead}
            className="btn-ghost text-xs"
          >
            {busyAll ? "Marking..." : "Mark all as read"}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-2 text-sm text-danger">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {items.map((n) => (
          <div
            key={n.id}
            className={`card flex flex-wrap items-start justify-between gap-3 transition ${
              n.is_read ? "opacity-80" : "border-primary/40 bg-primary-subtle/20"
            }`}
          >
            <div className="space-y-1 flex-1">
              <div className="flex items-center gap-2">
                {!n.is_read && <span className="h-2 w-2 rounded-full bg-primary" />}
                <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                  {n.type.replaceAll("_", " ")}
                </span>
              </div>
              <p className="font-medium text-main">{n.message}</p>
              <p className="text-xs text-muted">{formatDateTime(n.created_at)}</p>
            </div>

            <div className="flex items-center gap-2">
              {n.link && (
                <Link href={n.link} className="btn-ghost text-xs">
                  Open &rarr;
                </Link>
              )}
              {!n.is_read && (
                <button
                  type="button"
                  disabled={busyId === n.id}
                  onClick={() => handleMarkRead(n.id)}
                  className="btn-ghost text-xs"
                >
                  {busyId === n.id ? "Saving..." : "Mark read"}
                </button>
              )}
            </div>
          </div>
        ))}

        {items.length === 0 && (
          <div className="card text-center py-8 text-muted">
            {unreadOnly ? "You have no unread notifications." : "No notifications yet."}
          </div>
        )}
      </div>
    </div>
  );
}
