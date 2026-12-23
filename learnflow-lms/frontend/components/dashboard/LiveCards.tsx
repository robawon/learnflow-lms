"use client";

import Link from "next/link";
import {
  BentoBarChart,
  BentoFocusCard,
  BentoKpiCard,
  BentoSemiGauge,
} from "@/components/dashboard/BentoWidgets";
import GlowButton from "@/components/ui/GlowButton";
import { formatCountdown, useLiveDashboard } from "@/lib/hooks/useLiveDashboard";

// Subtle refresh bar above live bento dashboard metrics.
function LiveHeader({ title, onRefresh }: { title: string; onRefresh: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="font-sans text-sm font-semibold text-muted">{title}</h2>
      <button
        type="button"
        onClick={onRefresh}
        className="rounded-full border border-border bg-surface px-3.5 py-1 text-xs font-semibold text-muted transition hover:border-primary/40 hover:text-primary"
      >
        Refresh
      </button>
    </div>
  );
}

// Skeleton placeholder bento grid while live data is loading.
function LiveSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-36 animate-pulse rounded-[24px] border border-border bg-surface-2/60 p-5" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="h-64 animate-pulse rounded-[24px] border border-border bg-surface-2/60 lg:col-span-5" />
        <div className="h-64 animate-pulse rounded-[24px] border border-border bg-surface-2/60 lg:col-span-4" />
        <div className="h-64 animate-pulse rounded-[24px] border border-border bg-surface-2/60 lg:col-span-3" />
      </div>
    </div>
  );
}

// Error banner with retry button when live dashboard fails to load.
function LiveError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-danger/30 bg-danger-subtle/50 p-4 text-sm text-danger">
      <span>Live overview unavailable: {message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-full bg-danger px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90"
      >
        Retry
      </button>
    </div>
  );
}

export interface StudentDashboardData {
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

// Live bento KPI cards for the Student dashboard.
export function StudentLiveCards({ initialData = null }: { initialData?: StudentDashboardData | null }) {
  const { data, loading, error, now, refresh } = useLiveDashboard<StudentDashboardData>("student", initialData);

  if (loading) return <LiveSkeleton />;
  if (error || !data) return <LiveError message={error ?? "No data"} onRetry={refresh} />;

  const goalPct = data.weekly_goal > 0 ? Math.min(100, Math.round((data.week_minutes / data.weekly_goal) * 100)) : 0;
  const continuePct =
    data.continue_learning && data.continue_learning.total_lessons > 0
      ? Math.round((data.continue_learning.completed_lessons / data.continue_learning.total_lessons) * 100)
      : 0;

  return (
    <section className="space-y-4">
      <LiveHeader title="Study pulse" onRefresh={refresh} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <BentoKpiCard
          featured
          label="Weekly Study Goal"
          valueNode={
            <span>
              {data.week_minutes}
              <span className="ml-1.5 text-base font-medium opacity-80">/ {data.weekly_goal}m</span>
            </span>
          }
          badgeText={`${goalPct}%`}
          caption={`${data.streak_days}d streak`}
          href="/student/planner"
        />

        <BentoKpiCard
          label="Next Deadline"
          valueNode={
            <span className="font-mono text-2xl sm:text-3xl">
              {data.next_deadline ? formatCountdown(data.next_deadline.due_at, now) : "Caught up"}
            </span>
          }
          caption={data.next_deadline ? data.next_deadline.title : "No pending assignments"}
          href={data.next_deadline ? `/student/assignments/${data.next_deadline.id}` : "/student/assignments"}
        />

        <BentoKpiCard
          label="Next Study Session"
          valueNode={
            <span className="font-mono text-2xl sm:text-3xl">
              {data.next_session ? formatCountdown(data.next_session.planned_start, now) : "None"}
            </span>
          }
          caption={
            data.next_session
              ? `${data.next_session.method_name ?? "Focus"} · ${data.next_session.planned_minutes}m`
              : "Schedule a focus block"
          }
          href={data.next_session ? `/student/planner/sessions/${data.next_session.id}` : "/student/planner/new"}
        />

        <BentoKpiCard
          label={data.missed_sessions > 0 ? "Missed Sessions" : "New Grades (7d)"}
          value={data.missed_sessions > 0 ? data.missed_sessions : data.new_grades}
          caption={
            data.missed_sessions > 0
              ? "Open planner to reschedule"
              : `${data.pending_enrollments} pending enrollments`
          }
          href={data.missed_sessions > 0 ? "/student/planner" : "/student/grades"}
        />
      </div>

      {data.continue_learning && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-border bg-surface p-5 shadow-sm">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-primary">Continue learning</p>
            <p className="mt-0.5 truncate font-serif text-lg font-bold text-main">
              {data.continue_learning.course_title}
            </p>
            <p className="mt-0.5 text-xs text-muted tabular-nums">
              {data.continue_learning.completed_lessons} of {data.continue_learning.total_lessons} lessons completed ({continuePct}%)
            </p>
          </div>
          <Link href={`/student/courses/${data.continue_learning.course_id}`}>
            <GlowButton variant="primary" size="sm">
              Resume course &rarr;
            </GlowButton>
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

// Live bento KPI + analytics cards for the Instructor dashboard.
export function InstructorLiveCards() {
  const { data, loading, error, refresh } = useLiveDashboard<InstructorDashboardData>("instructor");

  if (loading) return <LiveSkeleton />;
  if (error || !data) return <LiveError message={error ?? "No data"} onRetry={refresh} />;

  const totalCourses =
    data.courses_by_status.published + data.courses_by_status.draft + data.courses_by_status.archived;
  const publishedPct = totalCourses > 0 ? Math.round((data.courses_by_status.published / totalCourses) * 100) : 0;

  return (
    <section className="space-y-4">
      <LiveHeader title="Teaching overview" onRefresh={refresh} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <BentoKpiCard
          featured
          label="Active Students"
          value={data.total_students}
          badgeText={data.latest_avg_score !== null ? `${data.latest_avg_score}%` : undefined}
          caption={data.latest_avg_score !== null ? "Latest graded average" : "No graded work yet"}
        />

        <BentoKpiCard
          label="Waiting for Grading"
          value={data.waiting_grading}
          caption={`${data.late_submissions} late submissions`}
        />

        <BentoKpiCard
          label="Pending Enrollments"
          value={data.pending_enrollments}
          caption="Awaiting your approval"
        />

        <BentoKpiCard
          label="Published Courses"
          value={data.courses_by_status.published}
          caption={`${data.courses_by_status.draft} draft · ${data.courses_by_status.archived} archived`}
          href="/instructor/courses/new"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <BentoBarChart
            title="Course & Grading Breakdown"
            subtitle="Live counts across your classes"
            items={[
              { label: "Pub", value: data.courses_by_status.published, highlight: "primary" },
              { label: "Draft", value: data.courses_by_status.draft, highlight: "focus" },
              { label: "Arch", value: data.courses_by_status.archived, highlight: "dark" },
              { label: "Grade", value: data.waiting_grading, highlight: "primary" },
              { label: "Enroll", value: data.pending_enrollments, highlight: "focus" },
              { label: "Late", value: data.late_submissions, highlight: "dark" },
            ]}
          />
        </div>

        <div className="lg:col-span-4">
          <BentoSemiGauge
            title="Course Readiness"
            percentage={publishedPct}
            centerLabel="Published"
            segments={[
              { label: "Published", value: data.courses_by_status.published, tone: "primary" },
              { label: "Draft", value: data.courses_by_status.draft, tone: "dark" },
              { label: "Archived", value: data.courses_by_status.archived, tone: "hatch" },
            ]}
          />
        </div>

        <div className="lg:col-span-3">
          <BentoFocusCard
            label="Latest Avg Score"
            value={data.latest_avg_score !== null ? `${data.latest_avg_score}%` : "—"}
            sublabel={`${data.waiting_grading} submissions waiting review`}
            actionHref="/instructor/courses/new"
            actionLabel="Create course"
          />
        </div>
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

// Live bento KPI + analytics cards for the Admin dashboard.
export function AdminLiveCards({ pendingApplications = 0 }: { pendingApplications?: number }) {
  const { data, loading, error, refresh } = useLiveDashboard<AdminDashboardData>("admin");

  if (loading) return <LiveSkeleton />;
  if (error || !data) return <LiveError message={error ?? "No data"} onRetry={refresh} />;

  const totalUsers =
    data.users_by_role.student + data.users_by_role.instructor + data.users_by_role.admin;
  const totalCourses =
    data.courses_by_status.published + data.courses_by_status.draft + data.courses_by_status.archived;
  const publishedPct =
    totalCourses > 0 ? Math.round((data.courses_by_status.published / totalCourses) * 100) : 0;

  return (
    <section className="space-y-4">
      <LiveHeader title="Platform overview" onRefresh={refresh} />

      {/* Top 4-card Donezo bento KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <BentoKpiCard
          featured
          label="Total Users"
          value={totalUsers}
          badgeText={`+${data.new_signups_week}`}
          caption="Joined this week"
          href="/admin"
        />

        <BentoKpiCard
          label="Published Courses"
          value={data.courses_by_status.published}
          caption={`${data.courses_by_status.draft} draft · ${data.courses_by_status.archived} archived`}
          href="/admin/courses"
        />

        <BentoKpiCard
          label="Active Enrollments"
          value={data.active_enrollments}
          caption={`${data.pending_enrollments} pending requests`}
          href="/admin/courses"
        />

        <BentoKpiCard
          label="Pending Instructors"
          value={pendingApplications}
          caption={`${data.suspended_accounts} suspended accounts`}
          href="/admin/applications"
        />
      </div>

      {/* Bento analytics row */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <BentoBarChart
            title="Account & Activity Mix"
            subtitle="Live counts from your database"
            items={[
              { label: "Stud", value: data.users_by_role.student, highlight: "primary" },
              { label: "Instr", value: data.users_by_role.instructor, highlight: "dark" },
              { label: "Admin", value: data.users_by_role.admin, highlight: "focus" },
              { label: "Susp", value: data.suspended_accounts, highlight: "dark" },
              { label: "Subm", value: data.submissions_today, highlight: "primary" },
              { label: "Sess", value: data.sessions_today, highlight: "focus" },
            ]}
          />
        </div>

        <div className="lg:col-span-4">
          <BentoSemiGauge
            title="Course Status"
            percentage={publishedPct}
            centerLabel="Published"
            segments={[
              { label: "Published", value: data.courses_by_status.published, tone: "primary" },
              { label: "Draft", value: data.courses_by_status.draft, tone: "dark" },
              { label: "Archived", value: data.courses_by_status.archived, tone: "hatch" },
            ]}
          />
        </div>

        <div className="lg:col-span-3">
          <BentoFocusCard
            label="Activity Today"
            value={String(data.submissions_today + data.sessions_today)}
            sublabel={`${data.submissions_today} submissions · ${data.sessions_today} sessions`}
            actionHref="/admin/applications"
            actionLabel={pendingApplications > 0 ? `Review ${pendingApplications} pending` : "Open applications"}
          />
        </div>
      </div>
    </section>
  );
}
