"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Maps LearnFlow navigation link labels to crisp outline SVG icons for the collapsible sidebar.
function NavIcon({ label, className = "h-[18px] w-[18px]" }: { label: string; className?: string }) {
  const key = label.toLowerCase();

  if (key.includes("dashboard")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    );
  }
  if (key.includes("user")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  if (key.includes("application")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6" />
        <path d="M9 15l2 2 4-4" />
      </svg>
    );
  }
  if (key.includes("moderation")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M12 8v4" />
        <path d="M12 16h.01" />
      </svg>
    );
  }
  if (key.includes("new course") || key.includes("plan a session")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    );
  }
  if (key.includes("catalog")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7" />
        <path d="M21 21l-4.3-4.3" />
      </svg>
    );
  }
  if (key.includes("course")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
    );
  }
  if (key.includes("assignment")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </svg>
    );
  }
  if (key.includes("grade")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 3v18h18" />
        <path d="M7 16v-4M12 16V8M17 16v-6" />
      </svg>
    );
  }
  if (key.includes("group")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    );
  }
  if (key.includes("certificate")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="8" r="5" />
        <path d="M8.5 13L7 21l5-2.5L17 21l-1.5-8" />
      </svg>
    );
  }
  if (key.includes("notification")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
    );
  }
  if (key.includes("planner")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    );
  }
  if (key.includes("method")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.7.5 1 1.2 1 2v.3h6v-.3c0-.8.3-1.5 1-2A7 7 0 0 0 12 2z" />
      </svg>
    );
  }
  if (key.includes("setting")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

// NavLink: Pill navigation item with inverted concave active tab cutout for the floating sidebar rail.
export default function NavLink({
  href,
  label,
  exact = false,
  compact = false,
  collapsed = false,
  badge,
  icon,
}: {
  href: string;
  label: string;
  exact?: boolean;
  compact?: boolean;
  collapsed?: boolean;
  badge?: number;
  icon?: React.ReactNode;
}) {
  const pathname = usePathname();
  const active = exact
    ? pathname === href
    : pathname === href || pathname.startsWith(href + "/");

  if (compact) {
    return (
      <Link
        href={href}
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
          active
            ? "bg-cta text-cta-fg shadow-sm"
            : "border border-border bg-surface text-muted hover:border-primary/40 hover:text-main"
        }`}
      >
        <span>{label}</span>
        {typeof badge === "number" && badge > 0 && (
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
              active ? "bg-white/25 text-current" : "bg-primary text-white dark:text-bg"
            }`}
          >
            {badge}
          </span>
        )}
      </Link>
    );
  }

  // Collapsed icon-only circular rail item matching the slim pill reference.
  if (collapsed) {
    return (
      <Link
        href={href}
        title={label}
        aria-label={label}
        className={`relative mx-auto flex h-11 w-11 items-center justify-center rounded-full transition-all duration-200 ${
          active
            ? "bg-bg text-primary shadow-md"
            : "bg-white/10 text-white/85 hover:bg-white/20 hover:text-white dark:bg-surface-2/60 dark:text-muted dark:hover:bg-surface-2 dark:hover:text-main"
        }`}
      >
        {icon ?? <NavIcon label={label} className="h-[19px] w-[19px]" />}
        {typeof badge === "number" && badge > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-focus px-1 text-[9px] font-bold text-[#121622] shadow-sm">
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </Link>
    );
  }

  // Expanded sidebar item: active tab scoops cleanly into the right workspace canvas with concave corners.
  return (
    <Link
      href={href}
      className={`group relative flex items-center justify-between gap-2.5 text-sm transition-all duration-200 ${
        active
          ? "ml-3 rounded-l-full bg-bg pl-4 pr-5 py-3 font-bold text-primary dark:text-primary"
          : "mx-3 rounded-full bg-white/10 px-4 py-2.5 font-medium text-white/90 hover:bg-white/20 hover:text-white dark:bg-white/[0.04] dark:text-muted dark:hover:bg-white/[0.09] dark:hover:text-main"
      }`}
    >
      {/* Top & bottom inverted concave corner scoops on active tab */}
      {active && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-5 right-0 h-5 w-5"
            style={{
              background: "radial-gradient(circle at 0 0, transparent 20px, rgb(var(--color-bg)) 20.5px)",
            }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-5 right-0 h-5 w-5"
            style={{
              background: "radial-gradient(circle at 0 100%, transparent 20px, rgb(var(--color-bg)) 20.5px)",
            }}
          />
        </>
      )}
      <span className="relative z-10 flex items-center gap-3 min-w-0">
        <span className="shrink-0">{icon ?? <NavIcon label={label} />}</span>
        <span className="truncate">{label}</span>
      </span>
      {typeof badge === "number" && badge > 0 && (
        <span
          className={`relative z-10 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
            active
              ? "bg-primary text-white dark:text-bg"
              : "bg-focus text-[#121622]"
          }`}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Link>
  );
}
