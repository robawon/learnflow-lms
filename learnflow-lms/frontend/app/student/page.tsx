import Link from "next/link";
import { redirect } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import GlowButton from "@/components/ui/GlowButton";
import {
  BentoBarChart,
  BentoFocusCard,
  BentoSemiGauge,
} from "@/components/dashboard/BentoWidgets";
import { StudentLiveCards, type StudentDashboardData } from "@/components/dashboard/LiveCards";
import { StudyProgressCard } from "@/components/dashboard/StudyProgressCard";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import type { MyAssignmentItem, Profile, StudyProgress, StudySession } from "@/lib/types";
import { daysBetween, formatDateTime } from "@/lib/utils";

// Returns a time-of-day greeting label.
function getTimeOfDayGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

// Student Dashboard: renders live bento KPIs, weekly rounded bar chart, semicircle progress gauge, and task lists.
export default async function StudentHome() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const now = new Date();
  const weekAgoMs = now.getTime() - 7 * 86400000;

  const [profile, enrollmentsRes, assignmentsRes, sessions, initialDashboard, initialStudyProgress] =
    await Promise.all([
      serverApiFetch<Profile>("/me", { token }),
      serverApiFetchPaginated<{ id: string; status: string }>("/me/enrollments?status=active&page=1&pageSize=1", {
        token,
      }),
      serverApiFetchPaginated<MyAssignmentItem>("/me/assignments?page=1&pageSize=50", { token }),
      serverApiFetch<StudySession[]>("/me/study-sessions?page=1&pageSize=50", { token }),
      serverApiFetch<StudentDashboardData>("/dashboard/student", { token }).catch(() => null),
      serverApiFetch<StudyProgress>("/me/study-progress", { token }).catch(() => null),
    ]);

  const courseCount = enrollmentsRes.meta.total ?? 0;

  const upcomingDeadlines = assignmentsRes.data
    .filter((a) => new Date(a.due_at).getTime() >= now.getTime() && !a.my_submission)
    .slice(0, 5);

  const upcomingSessions = (sessions ?? [])
    .filter((s) => s.status === "planned" && new Date(s.planned_start).getTime() >= now.getTime())
    .slice(0, 5);

  const recentCompleted = (sessions ?? []).filter(
    (s) =>
      (s.status === "completed" || s.status === "partial") &&
      new Date(s.planned_start).getTime() >= weekAgoMs
  );

  const weekMinutes = recentCompleted.reduce((sum, s) => sum + (s.actual_minutes ?? 0), 0);
  const progressPercent = Math.min(100, Math.round((recentCompleted.length / 5) * 100));
  const greeting = getTimeOfDayGreeting();

  // Aggregate real study minutes across the last 7 days for the rounded bar chart.
  const dayNames = ["S", "M", "T", "W", "T", "F", "S"];
  const dailyBuckets = Array.from({ length: 7 }).map((_, idx) => {
    const d = new Date(now.getTime() - (6 - idx) * 86400000);
    const key = d.toISOString().slice(0, 10);
    const mins = (sessions ?? [])
      .filter((s) => (s.status === "completed" || s.status === "partial") && s.planned_start.slice(0, 10) === key)
      .reduce((sum, s) => sum + (s.actual_minutes ?? s.planned_minutes ?? 0), 0);
    return {
      label: dayNames[d.getDay()],
      value: mins,
      highlight: idx === 6 ? ("focus" as const) : mins > 0 ? ("primary" as const) : ("hatch" as const),
    };
  });

  const plannedCount = upcomingSessions.length;
  const completedCount = recentCompleted.length;
  const remainingTarget = Math.max(0, 5 - completedCount);

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title={`${greeting}, ${profile.full_name.split(" ")[0] ?? "Learner"}`}
        subtitle="Plan assignments, track deadlines, and stay focused with your study flow."
        action={
          <>
            <Link href="/student/planner/new">
              <GlowButton variant="primary" size="sm">
                <span>+ Plan session</span>
              </GlowButton>
            </Link>
            <Link href="/courses">
              <GlowButton variant="ghost" size="sm">
                Explore courses
              </GlowButton>
            </Link>
          </>
        }
      />

      {/* Live Bento KPI Strip */}
      <StudentLiveCards initialData={initialDashboard} />

      {/* Study Streak & Weekly Goal Progress */}
      <StudyProgressCard initialData={initialStudyProgress} />

      {/* Donezo-style Bento Analytics Row */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <BentoBarChart
            title="Study Analytics (Last 7 Days)"
            subtitle={`${weekMinutes} focused minutes completed`}
            items={dailyBuckets}
            unit="m"
          />
        </div>

        <div className="lg:col-span-4">
          <BentoSemiGauge
            title="Weekly Velocity"
            percentage={progressPercent}
            centerLabel="Target Done"
            segments={[
              { label: "Done", value: completedCount, tone: "primary" },
              { label: "Planned", value: plannedCount, tone: "dark" },
              { label: "Left", value: remainingTarget, tone: "hatch" },
            ]}
          />
        </div>

        <div className="lg:col-span-3">
          <BentoFocusCard
            label="Focus Minutes (7d)"
            value={`${weekMinutes}m`}
            sublabel={`${courseCount} active courses · ${upcomingDeadlines.length} due`}
            actionHref="/student/planner"
            actionLabel="Open planner"
          />
        </div>
      </div>

      {/* Deadlines & Sessions Split */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-[24px] border border-border bg-surface p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-sans text-base font-bold text-main">Priority Deadlines</h2>
            <Link
              href="/student/assignments"
              className="rounded-full border border-border bg-bg px-3.5 py-1 text-xs font-semibold text-main transition hover:border-primary/40 hover:text-primary"
            >
              View all
            </Link>
          </div>

          <div className="space-y-2.5">
            {upcomingDeadlines.map((d) => {
              const daysLeft = daysBetween(now, new Date(d.due_at));
              const urgencyBadge =
                daysLeft < 2
                  ? "bg-danger-subtle text-danger"
                  : daysLeft < 5
                  ? "bg-warning-subtle text-warning"
                  : "bg-success-subtle text-success";

              return (
                <Link
                  key={d.id}
                  href={`/student/assignments/${d.id}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-bg/50 px-4 py-3 transition hover:border-primary/40 hover:bg-surface-2/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-main">{d.title}</p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {d.courses?.title || "Course"} &middot; Due {formatDateTime(d.due_at)}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums ${urgencyBadge}`}>
                    {daysLeft < 0 ? "Overdue" : daysLeft === 0 ? "Today" : `${daysLeft}d left`}
                  </span>
                </Link>
              );
            })}

            {upcomingDeadlines.length === 0 && (
              <p className="py-6 text-center text-sm text-muted">No upcoming deadlines on your calendar.</p>
            )}
          </div>
        </section>

        <section className="rounded-[24px] border border-border bg-surface p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-sans text-base font-bold text-main">Planned Study Sessions</h2>
            <Link
              href="/student/planner/new"
              className="rounded-full border border-border bg-bg px-3.5 py-1 text-xs font-semibold text-main transition hover:border-primary/40 hover:text-primary"
            >
              + New
            </Link>
          </div>

          <div className="space-y-2.5">
            {upcomingSessions.map((s) => (
              <Link
                key={s.id}
                href={`/student/planner/sessions/${s.id}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-bg/50 px-4 py-3 transition hover:border-primary/40 hover:bg-surface-2/50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-main">{s.title}</p>
                  <p className="mt-0.5 text-xs text-muted tabular-nums">
                    {formatDateTime(s.planned_start)}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-main tabular-nums">
                  {s.planned_minutes}m
                </span>
              </Link>
            ))}

            {upcomingSessions.length === 0 && (
              <div className="py-6 text-center space-y-2">
                <p className="text-sm text-muted">No sessions scheduled yet.</p>
                <Link href="/student/planner/new" className="inline-block">
                  <GlowButton variant="primary" size="sm">
                    Plan your first session
                  </GlowButton>
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
