import Link from "next/link";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";
import { createClient } from "@/lib/supabase/server";

// Public top bar matching the warm-paper light header and floating midnight-navy pill header in dark mode.
export default async function PublicNav() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  let user = null;
  if (supabaseUrl && !supabaseUrl.includes("placeholder.supabase.co")) {
    const supabase = createClient();
    const res = await supabase.auth.getUser();
    user = res.data.user;
  }

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/80 bg-bg/90 backdrop-blur-md dark:border-b-0 dark:bg-transparent dark:pt-3">
      <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16">
        <div className="flex items-center justify-between gap-6 py-3.5 dark:rounded-full dark:border dark:border-border dark:bg-surface/90 dark:px-5 dark:py-2.5 dark:shadow-card dark:backdrop-blur-md">
          {/* Left: Brand mark + concise navigation links */}
          <div className="flex items-center gap-8 min-w-0">
            <Logo />

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-muted">
              <Link
                href="/courses"
                className="whitespace-nowrap shrink-0 transition hover:text-main"
              >
                Courses
              </Link>
              <Link
                href="/student/planner"
                className="whitespace-nowrap shrink-0 transition hover:text-main"
              >
                Study planner
              </Link>
              <Link
                href="/verify"
                className="whitespace-nowrap shrink-0 transition hover:text-main"
              >
                Certificates
              </Link>
            </nav>
          </div>

          {/* Right: Search shortcut, theme toggle, Sign in & Get started */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/courses"
              aria-label="Search courses"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-main"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </Link>

            <ThemeToggle />

            {user ? (
              <Link href="/dashboard" className="btn whitespace-nowrap px-5 py-2 text-sm">
                Dashboard &rarr;
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden sm:inline-flex whitespace-nowrap px-3 py-2 text-sm font-medium text-main transition hover:text-primary"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="btn whitespace-nowrap px-5 py-2 text-sm"
                >
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
