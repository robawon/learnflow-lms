import Link from "next/link";
import ProfileEditor from "@/components/lms/ProfileEditor";
import StatusBadge from "@/components/ui/StatusBadge";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { formatDay } from "@/lib/utils";
import type { Profile } from "@/lib/types";

// Shared Settings panel for admin, instructor, and student roles: profile, password, appearance, account info, and sign out.
export default function SettingsPanel({
  profile,
  roleLabel,
  dashboardHref,
}: {
  profile: Profile;
  roleLabel: string;
  dashboardHref: string;
}) {
  return (
    <div className="space-y-6 max-w-4xl">
      {/* Account & Role Summary */}
      <section className="rounded-3xl border border-border bg-surface p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Account overview</p>
          <p className="font-serif text-lg font-bold text-main">{roleLabel} account</p>
          <p className="text-xs text-muted">
            {profile.email ?? "No email on file"} &middot; Member since {formatDay(profile.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-border bg-surface-2 px-2.5 py-1 text-xs font-semibold capitalize text-main">
            {profile.role}
          </span>
          <StatusBadge status={profile.status} size="sm" />
        </div>
      </section>

      {/* Appearance & Preferences */}
      <section className="rounded-3xl border border-border bg-surface p-6 shadow-sm space-y-4">
        <div>
          <h3 className="font-serif text-lg font-bold text-main">Appearance &amp; Notifications</h3>
          <p className="text-xs text-muted mt-0.5">
            Personalize your display theme and manage your alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface-2/40 p-4">
          <div>
            <p className="text-sm font-semibold text-main">Color theme</p>
            <p className="text-xs text-muted">Switch between light and dark mode on this device.</p>
          </div>
          <ThemeToggle />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface-2/40 p-4">
          <div>
            <p className="text-sm font-semibold text-main">Notifications inbox</p>
            <p className="text-xs text-muted">Review course updates, approvals, and announcements.</p>
          </div>
          <Link href="/notifications" className="btn-ghost text-xs">
            Open notifications &rarr;
          </Link>
        </div>
      </section>

      {/* Editable Profile & Password Change */}
      <ProfileEditor initialProfile={profile} />

      {/* Session Actions */}
      <section className="rounded-3xl border border-border bg-surface p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-lg font-bold text-main">Session</h3>
          <p className="text-xs text-muted mt-0.5">
            Return to your dashboard or sign out of this browser session.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={dashboardHref} className="btn-ghost text-sm">
            Back to dashboard
          </Link>
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="rounded-full border border-danger/30 bg-danger-subtle px-4 py-2 text-sm font-semibold text-danger transition hover:bg-danger hover:text-white"
            >
              Sign out
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
