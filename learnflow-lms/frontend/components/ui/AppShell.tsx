"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AccountSwitcher from "./AccountSwitcher";
import Logo from "./Logo";
import NavLink from "./NavLink";
import ThemeToggle from "./ThemeToggle";
import type { Role } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
  badge?: number;
}

// AppShell: Signed-in workspace combining the collapsible notched floating pill sidebar
// and the rounded bento top utility bar while keeping LearnFlow's existing color tokens untouched.
export default function AppShell({
  roleLabel,
  userName,
  userEmail,
  userRole,
  avatarUrl,
  links,
  children,
}: {
  roleLabel: string;
  userName: string;
  userEmail?: string | null;
  userRole?: Role;
  avatarUrl?: string | null;
  links: NavItem[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const initials =
    userName
      .split(" ")
      .map((n) => n[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "U";

  const unreadBadge = links.find((l) => l.href === "/notifications")?.badge ?? 0;

  // Builds searchable quick-jump targets from portal navigation plus common pages.
  const searchTargets = useMemo(() => {
    const base = [...links, { href: "/profile", label: "Profile & Account" }];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base.slice(0, 6);
    return base.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 8);
  }, [links, searchQuery]);

  // Supports Cmd/Ctrl+F or Cmd/Ctrl+K quick focus inside the workspace utility bar.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
      }
    }
    function handleClickOutside(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Jumps directly to the top matched link when submitting the top search bar.
  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (searchTargets.length > 0) {
      setSearchOpen(false);
      setSearchQuery("");
      router.push(searchTargets[0].href);
    }
  }

  return (
    <div className="min-h-screen bg-bg text-main md:flex">
      {/* Desktop Floating Collapsible Notched Pill Sidebar */}
      <div className="hidden md:flex shrink-0 p-3 pr-0 sticky top-0 h-screen z-40">
        <aside
          className={`relative flex h-full flex-col justify-between overflow-visible rounded-[30px] bg-gradient-to-b from-primary via-primary to-primary-hover text-white shadow-card transition-all duration-300 dark:from-surface-2 dark:via-surface dark:to-surface dark:text-main dark:border dark:border-primary/20 dark:border-r-0 ${
            collapsed ? "w-[82px]" : "w-[254px]"
          }`}
        >
          {/* Ambient soft light circles clipped cleanly inside their own rounded layer so pop-outs never clip */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[30px]">
            <div className="absolute -top-12 -left-10 h-44 w-44 rounded-full bg-white/10 blur-3xl dark:bg-primary/15" />
            <div className="absolute bottom-10 -right-10 h-44 w-44 rounded-full bg-black/15 blur-3xl dark:bg-primary/10" />
          </div>

          {/* Top Brand Header + Collapse Toggle */}
          <div className="relative z-10 shrink-0 flex flex-col gap-3 px-4 pt-5 pb-3">
            <div className={`flex items-center ${collapsed ? "flex-col gap-3" : "justify-between gap-2"}`}>
              <Link
                href="/dashboard"
                className="group inline-flex items-center gap-2.5 min-w-0 focus-visible:outline-none"
                aria-label="LearnFlow Home"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30 text-white shadow-sm backdrop-blur-sm transition-transform duration-200 group-hover:scale-105 dark:bg-primary/20 dark:ring-primary/35 dark:text-primary">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 3L2 8.5L12 14L22 8.5L12 3Z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M6 10.7V17C6 18.5 8.7 20 12 20C15.3 20 18 18.5 18 17V10.7"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path d="M22 8.5V14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </span>
                {!collapsed && (
                  <span className="truncate font-serif text-xl font-bold tracking-tight text-white dark:text-main">
                    LearnFlow
                  </span>
                )}
              </Link>

              <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-white ring-1 ring-white/25 transition hover:bg-white/30 dark:bg-surface-2 dark:text-main dark:ring-border dark:hover:bg-primary/20 dark:hover:text-primary"
              >
                <svg
                  className={`h-4 w-4 transition-transform duration-200 ${collapsed ? "rotate-180" : ""}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
              </button>
            </div>

            {!collapsed && (
              <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-white/70 dark:text-muted">
                {roleLabel}
              </p>
            )}
          </div>

          {/* Primary Navigation Stack with Inverted Active Cutout (scrolls independently so footer stays pinned) */}
          <nav className={`relative z-10 min-h-0 flex-1 overflow-y-auto overflow-x-hidden scrollbar-none py-3 ${collapsed ? "space-y-2.5 px-2" : "space-y-2"}`}>
            {links.map((l) => (
              <NavLink
                key={l.href}
                href={l.href}
                label={l.label}
                exact={l.exact}
                collapsed={collapsed}
                badge={l.badge}
              />
            ))}
          </nav>

          {/* Pinned Sidebar Footer: Account Switcher & Sign Out (always visible, never clipped) */}
          <div className={`relative z-20 shrink-0 space-y-2.5 pb-5 pt-3 ${collapsed ? "px-2.5" : "px-4"}`}>
            <div className="h-px bg-white/20 dark:bg-border/70 mb-3" />

            <AccountSwitcher
              userName={userName}
              userEmail={userEmail}
              userRole={userRole}
              roleLabel={roleLabel}
              avatarUrl={avatarUrl}
              compact={collapsed}
              placement="right"
              tone="sidebar"
            />

            <form action="/auth/signout" method="post">
              <button
                type="submit"
                title="Sign out"
                aria-label="Sign out"
                className={`flex w-full items-center justify-center gap-2 rounded-full bg-white/15 text-xs font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/25 dark:bg-surface-2 dark:text-main dark:ring-border dark:hover:border-danger/40 dark:hover:bg-danger/15 dark:hover:text-danger ${
                  collapsed ? "h-10 w-10 mx-auto p-0" : "px-4 py-2.5"
                }`}
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                {!collapsed && <span>Sign out</span>}
              </button>
            </form>
          </div>
        </aside>
      </div>

      {/* Right Main Workspace Area (full screen width) */}
      <div className="min-w-0 flex-1 flex flex-col">
        {/* Desktop Floating Top Utility Bar */}
        <header className="hidden md:block sticky top-0 z-30 bg-bg/90 backdrop-blur-md px-5 pt-3 pb-2">
          <div className="flex w-full items-center justify-between gap-4 rounded-[22px] border border-border bg-surface px-5 py-2.5 shadow-sm">
            {/* Functional Search Pill */}
            <div ref={searchBoxRef} className="relative w-full max-w-md">
              <form onSubmit={handleSearchSubmit} className="flex items-center">
                <svg
                  className="pointer-events-none absolute left-3.5 h-4 w-4 text-muted"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path strokeLinecap="round" d="M21 21l-4.3-4.3" />
                </svg>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Search pages..."
                  aria-label="Search workspace pages"
                  className="w-full rounded-full border border-border bg-bg py-2 pl-10 pr-14 text-sm text-main placeholder-muted/70 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <span className="pointer-events-none absolute right-2.5 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                  ⌘K
                </span>
              </form>

              {searchOpen && (
                <div className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-border bg-surface p-1.5 shadow-lg">
                  {searchTargets.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-muted">No matching pages.</p>
                  ) : (
                    searchTargets.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery("");
                        }}
                        className="flex items-center justify-between rounded-xl px-3 py-2 text-sm text-main transition hover:bg-surface-2 hover:text-primary"
                      >
                        <span className="truncate font-medium">{item.label}</span>
                        <span className="text-[11px] text-muted">&rarr;</span>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Right Utility Icons + Profile Chip */}
            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                href="/notifications"
                aria-label="Notifications"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-muted transition hover:border-primary/40 hover:text-primary"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {unreadBadge > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-white dark:text-bg">
                    {unreadBadge > 9 ? "9+" : unreadBadge}
                  </span>
                )}
              </Link>

              <ThemeToggle />

              <Link
                href="/profile"
                className="flex items-center gap-2.5 rounded-full border border-border/70 bg-bg/60 py-1 pl-1 pr-3.5 transition hover:border-primary/40 hover:bg-surface-2"
              >
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarUrl}
                    alt={userName}
                    className="h-8 w-8 shrink-0 rounded-full object-cover border border-border"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white dark:text-bg">
                    {initials}
                  </span>
                )}
                <div className="min-w-0 max-w-[180px] text-left leading-tight">
                  <p className="truncate text-xs font-bold text-main">{userName}</p>
                  <p className="truncate text-[11px] text-muted">{userEmail ?? roleLabel}</p>
                </div>
              </Link>
            </div>
          </div>
        </header>

        {/* Mobile Top Navigation */}
        <header className="sticky top-0 z-30 border-b border-border/80 bg-surface/90 backdrop-blur-md md:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Logo href="/dashboard" />
            <div className="flex items-center gap-2">
              <AccountSwitcher
                userName={userName}
                userEmail={userEmail}
                userRole={userRole}
                roleLabel={roleLabel}
                avatarUrl={avatarUrl}
                compact
                placement="bottom"
              />
              <Link
                href="/profile"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-white dark:text-bg"
                aria-label="Profile"
              >
                {initials}
              </Link>
              <ThemeToggle />
              <form action="/auth/signout" method="post">
                <button className="text-xs font-semibold text-muted hover:text-danger">
                  Out
                </button>
              </form>
            </div>
          </div>
          <nav className="flex gap-2 overflow-x-auto px-4 pb-3 scrollbar-none">
            {links.map((l) => (
              <NavLink key={l.href} href={l.href} label={l.label} exact={l.exact} badge={l.badge} compact />
            ))}
          </nav>
        </header>

        {/* Full-Width Page Content Container */}
        <main className="flex-1 w-full px-4 py-5 md:px-5 md:py-5">
          <div className="w-full">{children}</div>
        </main>
      </div>
    </div>
  );
}
