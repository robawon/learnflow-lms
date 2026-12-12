"use client";

import Link from "next/link";
import GlowCard from "@/components/ui/GlowCard";
import GlowButton from "@/components/ui/GlowButton";
import { CountUp, ProgressRing } from "@/components/ui/Motion";
import { formatCountdown, useLiveDashboard } from "@/lib/hooks/useLiveDashboard";

// Live section header with pulsing green indicator dot (or amber polling indicator if Realtime drops).
function LiveHeader({
  title,
  realtimeConnected,
  onRefresh,
}: {
  title: string;
  realtimeConnected: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <span className="relative flex h-2.5 w-2.5">
          {realtimeConnected && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
          )}
          <span
            className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
              realtimeConnected ? "bg-success" : "bg-warning"
            }`}
          />
        </span>
        <span
          className={`text-xs font-bold uppercase tracking-wider ${
            realtimeConnected ? "text-success" : "text-warning"
          }`}
        >
          {realtimeConnected ? "Live" : "Updating every 30 s"}
        </span>
        <h2 className="font-serif text-lg font-bold text-main">{title}</h2>
      </div>
      <button
        type="button"
        onClick={onRefresh}
        className="text-xs font-semibold text-muted hover:text-primary transition"
      >
        Refresh
      </button>
    </div>
  );
}

// Skeleton placeholder grid while live data is loading.
function LiveSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-32 animate-pulse rounded-2xl border border-border bg-surface-2/60 p-5" />
      ))}
    </div>
  );
}

// Error banner with retry button shown only after 3 consecutive failed refreshes.
function LiveError({
  error,
  onRetry,
}: {
  error: { reason: string; address: string | null };
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger-subtle/40 p-4 text-sm text-danger">
      <div>
        <p className="font-semibold">Live updates paused: {error.reason}</p>
        {error.address && (
          <p className="mt-0.5 text-xs opacity-80">Tried: {error.address}</p>
        )}
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-full bg-danger px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
      >
        Retry
      </button>
    </div>
  );
}

interface StudentDashboardData {
  next_deadline: { id: string; title: string; due_at: string; course_title: string } | null;
  next_session: { id: string; title: string; planned_start: string; planned_minutes: number; method_name: string | null } | null;
  week_minutes: number;
  weekly_goal: number;
  streak_days: number;
  missed_sessions: number;
  continue_learning: { course_id: string; course_title: string; completed_lessons: number; total_lessons: number } | null;
  new_grades: number;
  pending_enrollments: number;
}

// Live cards for the Student dashboard.
export function StudentLiveCards() {
  const { data, loading, error, realtimeConnected, now, refresh } = useLiveDashboard<StudentDashboardData>("student");

  if (loading) return <LiveSkeleton />;
  if (error) return <LiveError error={error} onRetry={refresh} />;
  if (!data) return <LiveSkeleton />;

  const goalPct = data.weekly_goal > 0 ? Math.min(100, Math.round((data.week_minutes / data.weekly_goal) * 100)) : 0;
  const continuePct =
    data.continue_learning && data.continue_learning.total_lessons > 0
      ? Math.round((data.continue_learning.completed_lessons / data.continue_learning.total_lessons) * 100)
      : 0;

  const deadlineDays = data.next_deadline
    ? (new Date(data.next_deadline.due_at).getTime() - now) / 86400000
    : 99;
  const deadlineUrgency =
    deadlineDays < 2 ? "text-danger" : deadlineDays < 5 ? "text-warning" : "text-success";

  return (
    <section className="space-y-4">
      <LiveHeader title="Real-Time Study Pulse" realtimeConnected={realtimeConnected} onRefresh={refresh} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Next Deadline */}
        <Link href={data.next_deadline ? `/student/assignments/${data.next_deadline.id}` : "/student/assignments"}>
          <GlowCard glowColor={deadlineDays < 2 ? "subtle" : "blue"} className="h-full">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Next Deadline</p>
            {data.next_deadline ? (
              <>
                <p className={`mt-2 font-mono text-2xl font-extrabold ${deadlineUrgency}`}>
                  {formatCountdown(data.next_deadline.due_at, now)}
                </p>
                <p className="mt-1 truncate text-xs font-medium text-main">{data.next_deadline.title}</p>
              </>
            ) : (
              <p className="mt-3 text-sm text-muted">All caught up!</p>
            )}
          </GlowCard>
        </Link>

        {/* Next Study Session */}
        <Link href={data.next_session ? `/student/planner/sessions/${data.next_session.id}` : "/student/planner/new"}>
          <GlowCard glowColor="brown" className="h-full">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Next Study Session</p>
            {data.next_session ? (
              <>
                <p className="mt-2 font-mono text-2xl font-extrabold text-primary">
                  {formatCountdown(data.next_session.planned_start, now)}
                </p>
                <p className="mt-1 truncate text-xs text-muted">
                  {data.next_session.method_name ?? "Focus"} &middot; Start &rarr;
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm text-muted">No session planned</p>
            )}
          </GlowCard>
        </Link>

        {/* Weekly Study Goal Ring */}
        <Link href="/student/planner">
          <GlowCard className="flex items-center justify-between h-full">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Weekly Goal</p>
              <p className="mt-2 font-serif text-2xl font-extrabold text-main">
                <CountUp value={data.week_minutes} /> <span className="text-xs font-normal text-muted">/ {data.weekly_goal}m</span>
              </p>
              <p className="mt-1 text-xs text-muted">Streak: {data.streak_days} days 🔥</p>
            </div>
            <ProgressRing percentage={goalPct} size={60} strokeWidth={6} />
          </GlowCard>
        </Link>

        {/* Missed Sessions / Grades */}
        <Link href={data.missed_sessions > 0 ? "/student/planner" : "/student/assignments"}>
          <GlowCard glowColor={data.missed_sessions > 0 ? "subtle" : "blue"} className="h-full">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              {data.missed_sessions > 0 ? "Missed Sessions" : "New Grades (7d)"}
            </p>
            <p className={`mt-2 font-serif text-3xl font-extrabold ${data.missed_sessions > 0 ? "text-danger" : "text-success"}`}>
              <CountUp value={data.missed_sessions > 0 ? data.missed_sessions : data.new_grades} />
            </p>
            <p className="mt-1 text-xs text-muted">
              {data.missed_sessions > 0
                ? "Tap to reschedule"
                : `${data.pending_enrollments} pending enrollments`}
            </p>
          </GlowCard>
        </Link>
      </div>

      {data.continue_learning && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">Continue Learning</p>
            <p className="font-serif text-base font-bold text-main">{data.continue_learning.course_title}</p>
            <p className="text-xs text-muted">
              {data.continue_learning.completed_lessons} of {data.continue_learning.total_lessons} lessons ({continuePct}%)
            </p>
          </div>
          <Link href={`/student/courses/${data.continue_learning.course_id}`}>
            <GlowButton variant="primary" size="sm">Resume &rarr;</GlowButton>
          </Link>
        </div>
      )}
    </section>
  );
}

interface InstructorDashboardData {
  waiting_grading: number;
  pending_enrollments: number;
  total_students: number;
  late_submissions: number;
  latest_avg_score: number | null;
  courses_by_status: { draft: number; published: number; archived: number };
}

// Live cards for the Instructor dashboard.
export function InstructorLiveCards() {
  const { data, loading, error, realtimeConnected, refresh } = useLiveDashboard<InstructorDashboardData>("instructor");

  if (loading) return <LiveSkeleton />;
  if (error) return <LiveError error={error} onRetry={refresh} />;
  if (!data) return <LiveSkeleton />;

  return (
    <section className="space-y-4">
      <LiveHeader title="Live Teaching Overview" realtimeConnected={realtimeConnected} onRefresh={refresh} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlowCard glowColor={data.waiting_grading > 0 ? "subtle" : "blue"}>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Waiting for Grading</p>
          <p className={`mt-2 font-serif text-3xl font-extrabold ${data.waiting_grading > 0 ? "text-warning" : "text-main"}`}>
            <CountUp value={data.waiting_grading} />
          </p>
          <p className="mt-1 text-xs text-muted">{data.late_submissions} late submissions</p>
        </GlowCard>

        <GlowCard glowColor="brown">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Pending Enrollments</p>
          <p className="mt-2 font-serif text-3xl font-extrabold text-accent">
            <CountUp value={data.pending_enrollments} />
          </p>
          <p className="mt-1 text-xs text-muted">Awaiting your approval</p>
        </GlowCard>

        <GlowCard>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Active Students</p>
          <p className="mt-2 font-serif text-3xl font-extrabold text-primary">
            <CountUp value={data.total_students} />
          </p>
          <p className="mt-1 text-xs text-muted">
            Latest avg: {data.latest_avg_score !== null ? `${data.latest_avg_score}%` : "N/A"}
          </p>
        </GlowCard>

        <GlowCard>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Courses by Status</p>
          <p className="mt-2 font-serif text-2xl font-extrabold text-main">
            {data.courses_by_status.published} Published
          </p>
          <p className="mt-1 text-xs text-muted">
            {data.courses_by_status.draft} draft &middot; {data.courses_by_status.archived} archived
          </p>
        </GlowCard>
      </div>
    </section>
  );
}

interface AdminDashboardData {
  users_by_role: { student: number; instructor: number; admin: number };
  new_signups_week: number;
  suspended_accounts: number;
  courses_by_status: { draft: number; published: number; archived: number };
  active_enrollments: number;
  pending_enrollments: number;
  submissions_today: number;
  sessions_today: number;
}

// Live cards for the Admin dashboard.
export function AdminLiveCards() {
  const { data, loading, error, realtimeConnected, refresh } = useLiveDashboard<AdminDashboardData>("admin");

  if (loading) return <LiveSkeleton />;
  if (error) return <LiveError error={error} onRetry={refresh} />;
  if (!data) return <LiveSkeleton />;

  const totalUsers = data.users_by_role.student + data.users_by_role.instructor + data.users_by_role.admin;

  return (
    <section className="space-y-4">
      <LiveHeader title="Platform Live Telemetry" realtimeConnected={realtimeConnected} onRefresh={refresh} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlowCard>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Total Users</p>
          <p className="mt-2 font-serif text-3xl font-extrabold text-primary">
            <CountUp value={totalUsers} />
          </p>
          <p className="mt-1 text-xs text-muted">
            +{data.new_signups_week} this week &middot; {data.suspended_accounts} suspended
          </p>
        </GlowCard>

        <GlowCard glowColor="brown">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Courses</p>
          <p className="mt-2 font-serif text-3xl font-extrabold text-accent">
            <CountUp value={data.courses_by_status.published} />
          </p>
          <p className="mt-1 text-xs text-muted">
            {data.courses_by_status.draft} draft &middot; {data.courses_by_status.archived} archived
          </p>
        </GlowCard>

        <GlowCard>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Enrollments</p>
          <p className="mt-2 font-serif text-3xl font-extrabold text-success">
            <CountUp value={data.active_enrollments} />
          </p>
          <p className="mt-1 text-xs text-muted">{data.pending_enrollments} pending requests</p>
        </GlowCard>

        <GlowCard>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Activity Today</p>
          <p className="mt-2 font-serif text-3xl font-extrabold text-main">
            <CountUp value={data.submissions_today + data.sessions_today} />
          </p>
          <p className="mt-1 text-xs text-muted">
            {data.submissions_today} submissions &middot; {data.sessions_today} sessions
          </p>
        </GlowCard>
      </div>
    </section>
  );
}
