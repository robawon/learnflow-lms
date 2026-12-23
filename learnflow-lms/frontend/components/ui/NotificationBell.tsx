"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch, apiFetchPaginated } from "@/lib/api/client";
import { createClient } from "@/lib/supabase/client";
import type { AppNotification } from "@/lib/types";

const POLL_INTERVAL_MS = 30000;

// Formats an ISO timestamp into a concise relative label ("5 min ago", "2 hr ago", etc.).
function formatRelativeTime(iso: string, nowMs: number): string {
  const thenMs = new Date(iso).getTime();
  if (Number.isNaN(thenMs)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - thenMs) / 1000));

  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} wk ago`;
  return new Date(thenMs).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

// Pure SVG icon per notification type (announcement, grade, quiz, certificate, and fallback).
function NotificationTypeIcon({ type }: { type: string }) {
  const normalized = type.toLowerCase();

  if (normalized.includes("announcement")) {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-subtle text-primary">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m3 11 18-5v12L3 14v-3Z" />
          <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </svg>
      </span>
    );
  }

  if (normalized.includes("quiz")) {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-warning-subtle text-warning">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M9.5 9a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.7" />
          <path d="M12 17h.01" />
        </svg>
      </span>
    );
  }

  if (normalized.includes("certificate")) {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="9" r="5" />
          <path d="m9 13.5-1.5 7 4.5-2.5 4.5 2.5-1.5-7" />
        </svg>
      </span>
    );
  }

  if (normalized.includes("grade") || normalized.includes("submission")) {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-success-subtle text-success">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 12l2 2 4-4" />
          <circle cx="12" cy="12" r="9" />
        </svg>
      </span>
    );
  }

  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
    </span>
  );
}

// Header notification bell with red unread badge, dropdown of 5 latest notifications,
// keyboard navigation, outside-click/Escape dismissal, and Supabase Realtime + 30s polling refresh.
export default function NotificationBell({
  initialUnreadCount = 0,
}: {
  initialUnreadCount?: number;
}) {
  const router = useRouter();
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listLoaded, setListLoaded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Syncs initial server-provided badge if it changes across route navigations.
  useEffect(() => {
    setUnreadCount(initialUnreadCount);
  }, [initialUnreadCount]);

  // Fetches the current unread notification count from GET /me/notifications/count.
  const fetchCount = useCallback(async () => {
    try {
      let token: string | null = null;
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        token = session?.access_token ?? null;
      } catch {
        token = null;
      }

      const res = await apiFetch<{ unread: number }>("/me/notifications/count", { token });
      if (typeof res?.unread === "number") {
        setUnreadCount(res.unread);
      }
    } catch {
      // Keep the existing badge count visible on transient polling failures.
    }
  }, []);

  // Fetches the 5 latest notifications from GET /me/notifications.
  const fetchLatest = useCallback(async () => {
    setLoadingList((prev) => (listLoaded ? prev : true));
    setError(null);
    try {
      let token: string | null = null;
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        token = session?.access_token ?? null;
      } catch {
        token = null;
      }

      const res = await apiFetchPaginated<AppNotification, { unreadCount?: number }>(
        "/me/notifications?page=1&pageSize=5",
        { token }
      );
      setItems(res.data ?? []);
      setListLoaded(true);
      setNowMs(Date.now());
      if (typeof res.meta?.unreadCount === "number") {
        setUnreadCount(res.meta.unreadCount);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load notifications.");
    } finally {
      setLoadingList(false);
    }
  }, [listLoaded]);

  // Initial count sync + 30-second fallback polling (paused when tab is hidden).
  useEffect(() => {
    fetchCount();
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchCount();
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchCount]);

  // Refreshes relative timestamps while the dropdown is open.
  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [open]);

  // Supabase Realtime subscription matching lib/hooks/useLiveDashboard.ts pattern.
  useEffect(() => {
    try {
      const supabase = createClient();
      const channel = supabase.channel(`notification-bell-${menuId}`);
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        () => {
          fetchCount();
          if (open) {
            fetchLatest();
          }
        }
      );
      channel.subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } catch {
      return undefined;
    }
  }, [menuId, open, fetchCount, fetchLatest]);

  // Closes dropdown on outside pointer click and Escape key.
  useEffect(() => {
    if (!open) return;

    function handleMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  // Focuses the first interactive menu item when opening with the keyboard.
  function focusMenuItem(index: number) {
    const focusables = panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])');
    if (!focusables || focusables.length === 0) return;
    const clamped = ((index % focusables.length) + focusables.length) % focusables.length;
    focusables[clamped].focus();
  }

  // Handles ArrowUp/ArrowDown/Home/End navigation inside the dropdown menu.
  function handleMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const focusables = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []
    );
    if (focusables.length === 0) return;
    const currentIndex = focusables.indexOf(document.activeElement as HTMLElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusMenuItem(currentIndex < 0 ? 0 : currentIndex + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusMenuItem(currentIndex < 0 ? focusables.length - 1 : currentIndex - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusMenuItem(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusMenuItem(focusables.length - 1);
    }
  }

  // Toggles the dropdown and fetches the latest 5 notifications when opening.
  function handleToggle() {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        void fetchLatest();
      }
      return next;
    });
  }

  // Supports ArrowDown on the bell button to open and focus the first item.
  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        void fetchLatest();
      }
      requestAnimationFrame(() => focusMenuItem(0));
    }
  }

  // Marks one notification as read (if unread) and navigates to its target link.
  async function handleItemClick(notification: AppNotification) {
    setError(null);
    if (!notification.is_read) {
      setBusyId(notification.id);
      setItems((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await apiFetch(`/me/notifications/${notification.id}/read`, { method: "PATCH" });
      } catch {
        // Re-sync state cleanly if marking read failed.
        void fetchCount();
      } finally {
        setBusyId(null);
      }
    }

    setOpen(false);
    const target = notification.link || "/notifications";
    router.push(target);
    router.refresh();
  }

  // Marks all unread notifications as read using the existing POST /me/notifications/read-all endpoint.
  async function handleMarkAllRead() {
    if (busyAll || unreadCount === 0) return;
    setBusyAll(true);
    setError(null);
    try {
      await apiFetch("/me/notifications/read-all", { method: "POST" });
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark all as read.");
    } finally {
      setBusyAll(false);
    }
  }

  const badgeText = unreadCount > 9 ? "9+" : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        onKeyDown={handleTriggerKeyDown}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
          open
            ? "border-primary/50 bg-surface-2 text-primary"
            : "border-border bg-surface text-muted hover:border-primary/40 hover:text-primary"
        }`}
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span
            data-testid="notification-badge"
            className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-danger px-1 text-[9px] font-bold leading-none text-white ring-2 ring-surface tabular-nums"
          >
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          id={menuId}
          role="menu"
          aria-label="Recent notifications"
          onKeyDown={handleMenuKeyDown}
          className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-surface text-main shadow-card-hover"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-border/80 px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="font-sans text-sm font-bold text-main">Notifications</h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-danger-subtle px-2 py-0.5 text-[10px] font-bold text-danger tabular-nums">
                  {badgeText} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                role="menuitem"
                disabled={busyAll}
                onClick={handleMarkAllRead}
                className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition hover:bg-primary-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
              >
                {busyAll ? "Marking..." : "Mark all as read"}
              </button>
            )}
          </div>

          {/* Body */}
          <div className="max-h-[360px] overflow-y-auto divide-y divide-border/60">
            {loadingList && items.length === 0 && (
              <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading notifications">
                {[1, 2, 3].map((row) => (
                  <div key={row} className="flex items-start gap-3">
                    <div className="h-8 w-8 shrink-0 animate-pulse rounded-xl bg-surface-2" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3.5 w-4/5 animate-pulse rounded-full bg-surface-2" />
                      <div className="h-2.5 w-1/3 animate-pulse rounded-full bg-surface-2/80" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!loadingList && error && (
              <div className="px-4 py-4 text-center space-y-2">
                <p className="text-xs text-danger">{error}</p>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void fetchLatest()}
                  className="rounded-full border border-border bg-bg px-3 py-1 text-xs font-semibold text-main transition hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  Retry
                </button>
              </div>
            )}

            {!loadingList && !error && items.length === 0 && (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-main">All caught up</p>
                <p className="mt-1 text-xs text-muted">No notifications yet.</p>
              </div>
            )}

            {!error &&
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  role="menuitem"
                  disabled={busyId === n.id}
                  onClick={() => void handleItemClick(n)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 ${
                    n.is_read
                      ? "bg-surface hover:bg-surface-2/70"
                      : "bg-primary-subtle/25 hover:bg-primary-subtle/40"
                  }`}
                >
                  <NotificationTypeIcon type={n.type} />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs leading-snug line-clamp-2 ${
                        n.is_read ? "font-normal text-main/85" : "font-bold text-main"
                      }`}
                    >
                      {n.message}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted tabular-nums">
                      <span className="capitalize">{n.type.replaceAll("_", " ")}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{formatRelativeTime(n.created_at, nowMs)}</span>
                    </p>
                  </div>
                  {!n.is_read && (
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-danger"
                      aria-label="Unread"
                    />
                  )}
                </button>
              ))}
          </div>

          {/* Footer */}
          <div className="border-t border-border/80 bg-bg/50 px-3 py-2">
            <Link
              href="/notifications"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary-subtle/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <span>View all</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
