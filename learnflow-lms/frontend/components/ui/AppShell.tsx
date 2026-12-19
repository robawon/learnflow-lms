"use client";

import React, { useState } from "react";
import Link from "next/link";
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

// AppShell: The main signed-in layout for student, instructor and admin portals.
// Features a collapsible sleek sidebar, user avatar with initials, optional nav badges, account switcher, profile link, and theme toggle.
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
  const [collapsed, setCollapsed] = useState(false);

  // Extract user initials
  const initials = userName
    .split(" ")
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase() || "U";

  return (
    <div className="min-h-screen bg-bg text-main md:flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-border bg-surface transition-all duration-300 ${
          collapsed ? "w-20" : "w-64 shrink-0"
        }`}
      >
        {/* Top brand header & collapse toggle */}
        <div className="flex items-center justify-between px-5 py-5 border-b border-border/40">
          <Logo compact={collapsed} />
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-main"
          >
            <svg
              className={`h-4 w-4 transition-transform duration-200 ${collapsed ? "rotate-180" : ""}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
            </svg>
          </button>
        </div>

        {/* Role label */}
        {!collapsed && (
          <div className="px-5 pt-4 pb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
              {roleLabel} Portal
            </span>
          </div>
        )}

        {/* Navigation links */}
        <nav className="flex-1 space-y-1.5 p-3">
          {links.map((l) => (
            <div key={l.href} className="relative flex items-center">
              <div className="flex-1">
                <NavLink href={l.href} label={collapsed ? "" : l.label} exact={l.exact} />
              </div>
              {!collapsed && typeof l.badge === "number" && l.badge > 0 && (
                <span className="pointer-events-none absolute right-3 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-white dark:text-bg shadow-sm">
                  {l.badge}
                </span>
              )}
            </div>
          ))}
        </nav>

        {/* User profile, account switcher & actions footer */}
        <div className="border-t border-border/60 p-4 space-y-2.5 bg-surface-2/40">
          <div className="flex items-center justify-between">
            <Link href="/profile" className="flex items-center gap-3 overflow-hidden group">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={userName}
                  className="h-9 w-9 shrink-0 rounded-full object-cover border border-border shadow-sm"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 border border-primary/25 font-semibold text-primary shadow-sm">
                  {initials}
                </div>
              )}
              {!collapsed && (
                <div className="truncate text-left">
                  <p className="truncate text-sm font-semibold text-main group-hover:text-primary transition">
                    {userName}
                  </p>
                  <p className="text-xs text-muted capitalize">Profile &middot; {roleLabel}</p>
                </div>
              )}
            </Link>
            {!collapsed && <ThemeToggle />}
          </div>

          <AccountSwitcher
            userName={userName}
            userEmail={userEmail}
            userRole={userRole}
            roleLabel={roleLabel}
            avatarUrl={avatarUrl}
            compact={collapsed}
            placement="top"
          />

          <form action="/auth/signout" method="post">
            <button
              className={`w-full rounded-xl border border-border bg-surface text-xs font-semibold text-muted transition hover:border-danger/40 hover:bg-danger/10 hover:text-danger ${
                collapsed ? "p-2 text-center" : "px-3 py-2 text-left"
              }`}
            >
              {collapsed ? "Out" : "Sign out"}
            </button>
          </form>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="min-w-0 flex-1 flex flex-col">
        {/* Mobile top navigation with glass/blur backdrop */}
        <header className="sticky top-0 z-30 border-b border-border/80 bg-surface/85 backdrop-blur-md md:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Logo />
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
              <Link href="/profile" className="text-xs font-semibold text-primary hover:underline">
                Profile
              </Link>
              <ThemeToggle />
              <form action="/auth/signout" method="post">
                <button className="text-xs font-semibold text-muted hover:text-danger">
                  Sign out
                </button>
              </form>
            </div>
          </div>
          <nav className="flex gap-2 overflow-x-auto px-4 pb-3 scrollbar-none">
            {links.map((l) => (
              <div key={l.href} className="relative flex items-center shrink-0">
                <NavLink href={l.href} label={l.label} exact={l.exact} compact />
                {typeof l.badge === "number" && l.badge > 0 && (
                  <span className="ml-1 rounded-full bg-warning px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {l.badge}
                  </span>
                )}
              </div>
            ))}
          </nav>
        </header>

        {/* Page Content Container */}
        <main className="flex-1 px-4 py-6 md:px-10 md:py-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
