"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import GlowButton from "@/components/ui/GlowButton";
import { apiFetch } from "@/lib/api/client";
import { createClient } from "@/lib/supabase/client";
import type { StudyProgress } from "@/lib/types";

const WEEKDAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];

// Formats YYYY-MM-DD (UTC) as a single weekday letter and short readable label.
function getDayMeta(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const initial = WEEKDAY_INITIALS[dt.getUTCDay()];
  const shortLabel = dt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return { initial, shortLabel };
}

// Pure SVG flame icon for the study streak display (no icon library dependency).
function FlameIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`h-6 w-6 shrink-0 transition-transform duration-300 ${
        active ? "text-focus" : "text-muted/60"
      }`}
      fill={active ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={active ? 1.5 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2.5c.8 2.6-.2 4.8-1.9 6.5-1.1 1.1-1.9 2.3-1.9 4a3.8 3.8 0 0 0 7.6 0c0-1.1-.4-2.1-1-3 2.5 1.1 4.2 3.6 4.2 6.5a7 7 0 1 1-14 0c0-3.3 2.1-6.1 4.6-8.4C10.9 6.8 11.8 4.8 12 2.5Z" />
      {active && (
        <path
          d="M12 19a2.5 2.5 0 0 0 2.5-2.5c0-1.4-1.2-2.4-2.5-3.5-1.3 1.1-2.5 2.1-2.5 3.5A2.5 2.5 0 0 0 12 19Z"
          className="fill-surface"
          stroke="none"
        />
      )}
    </svg>
  );
}

// Loading skeleton matching the final card layout to avoid layout shift.
function StudyProgressSkeleton() {
  return (
    <section
      className="rounded-[24px] border border-border bg-surface p-5 sm:p-6 shadow-sm"
      aria-busy="true"
      aria-label="Loading study progress"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-4 w-40 animate-pulse rounded-full bg-surface-2" />
          <div className="h-3 w-56 animate-pulse rounded-full bg-surface-2/80" />
        </div>
        <div className="h-7 w-20 animate-pulse rounded-full bg-surface-2" />
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-12 md:items-center">
        <div className="flex items-center gap-4 md:col-span-4">
          <div className="h-[104px] w-[104px] shrink-0 animate-pulse rounded-full bg-surface-2" />
          <div className="space-y-2">
            <div className="h-5 w-24 animate-pulse rounded-full bg-surface-2" />
            <div className="h-3 w-28 animate-pulse rounded-full bg-surface-2/80" />
          </div>
        </div>

        <div className="flex items-center gap-3.5 md:col-span-3">
          <div className="h-12 w-12 shrink-0 animate-pulse rounded-2xl bg-surface-2" />
          <div className="space-y-2">
            <div className="h-6 w-20 animate-pulse rounded-full bg-surface-2" />
            <div className="h-3 w-24 animate-pulse rounded-full bg-surface-2/80" />
          </div>
        </div>

        <div className="flex h-24 items-end justify-between gap-2 md:col-span-5">
          {[42, 68, 28, 86, 54, 34, 72].map((h, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-2 justify-end h-full">
              <div
                className="w-full max-w-[30px] animate-pulse rounded-full bg-surface-2"
                style={{ height: `${h}%` }}
              />
              <div className="h-2.5 w-3 animate-pulse rounded-full bg-surface-2/80" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// Student dashboard card showing weekly goal circular ring, streak flame counter, and 7-day bar strip.
export function StudyProgressCard({ initialData = null }: { initialData?: StudyProgress | null }) {
  const [data, setData] = useState<StudyProgress | null>(initialData);
  const [loading, setLoading] = useState(initialData === null);
  const [error, setError] = useState<string | null>(null);
  const hasDataRef = useRef(initialData !== null);

  const loadProgress = useCallback(async () => {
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

      const result = await apiFetch<StudyProgress>("/me/study-progress", { token });
      hasDataRef.current = true;
      setData(result);
      setError(null);
    } catch (err) {
      if (!hasDataRef.current) {
        setError(err instanceof Error ? err.message : "Failed to load study progress");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialData === null) {
      loadProgress();
    }
    const interval = setInterval(() => {
      if (!document.hidden) {
        loadProgress();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [loadProgress, initialData]);

  useEffect(() => {
    try {
      const supabase = createClient();
      const channel = supabase.channel("student-study-progress");
      ["study_sessions", "planner_preferences"].forEach((table) => {
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          () => {
            loadProgress();
          }
        );
      });
      channel.subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } catch {
      return undefined;
    }
  }, [loadProgress]);

  if (loading) return <StudyProgressSkeleton />;

  if (error || !data) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-danger/30 bg-danger-subtle/50 p-5 text-sm text-danger">
        <span>Study streak &amp; goal unavailable: {error ?? "No data"}</span>
        <button
          type="button"
          onClick={loadProgress}
          className="rounded-full bg-danger px-4 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
        >
          Retry
        </button>
      </section>
    );
  }

  const pct =
    data.weekly_goal_minutes > 0
      ? Math.min(100, Math.round((data.minutes_this_week / data.weekly_goal_minutes) * 100))
      : 0;
  const goalMet = data.minutes_this_week >= data.weekly_goal_minutes;
  const remainingMinutes = Math.max(0, data.weekly_goal_minutes - data.minutes_this_week);
  const maxDayMinutes = Math.max(1, ...data.last_7_days.map((d) => d.minutes));
  const hasAnyActivity =
    data.minutes_this_week > 0 ||
    data.current_streak_days > 0 ||
    data.longest_streak_days > 0 ||
    data.last_7_days.some((d) => d.minutes > 0);

  // Circular progress ring SVG geometry.
  const ringSize = 104;
  const strokeWidth = 10;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct / 100);

  return (
    <section className="rounded-[24px] border border-border bg-surface p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-sans text-base font-bold text-main">Study Streak &amp; Weekly Goal</h2>
          <p className="mt-0.5 text-xs text-muted">
            UTC Monday&ndash;Sunday progress across completed and partial sessions
          </p>
        </div>

        <Link
          href="/student/planner"
          className="rounded-full border border-border bg-bg px-3.5 py-1 text-xs font-semibold text-main transition hover:border-primary/40 hover:text-primary"
        >
          {goalMet ? "Goal met" : "Adjust goal"}
        </Link>
      </div>

      {!hasAnyActivity ? (
        <div className="mt-5 flex flex-col items-start justify-between gap-5 rounded-2xl border border-dashed border-border bg-bg/50 p-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="relative flex h-[76px] w-[76px] shrink-0 items-center justify-center">
              <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden="true">
                <circle
                  cx="40"
                  cy="40"
                  r="33"
                  fill="none"
                  stroke="rgb(var(--color-border))"
                  strokeWidth="8"
                />
              </svg>
              <FlameIcon active={false} />
            </div>
            <div>
              <p className="font-sans text-sm font-bold text-main">No study sessions logged yet</p>
              <p className="mt-1 text-xs text-muted tabular-nums">
                Weekly target: {data.weekly_goal_minutes} min &middot; Finish a session to start your streak.
              </p>
            </div>
          </div>

          <Link href="/student/planner/new" className="shrink-0">
            <GlowButton variant="primary" size="sm">
              Plan your first session
            </GlowButton>
          </Link>
        </div>
      ) : (
        <div className="mt-5 grid gap-6 md:grid-cols-12 md:items-center">
          {/* Circular weekly goal progress ring */}
          <div className="flex items-center gap-4 md:col-span-4">
            <div className="relative h-[104px] w-[104px] shrink-0">
              <svg
                viewBox={`0 0 ${ringSize} ${ringSize}`}
                className="h-full w-full -rotate-90"
                role="img"
                aria-label={`${pct}% of weekly study goal completed`}
              >
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  fill="none"
                  stroke="rgb(var(--color-border))"
                  strokeWidth={strokeWidth}
                />
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  fill="none"
                  stroke={goalMet ? "rgb(var(--color-success))" : "rgb(var(--color-primary))"}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-sans text-xl font-bold leading-none text-main tabular-nums">
                  {pct}%
                </span>
                <span className="mt-1 text-[10px] font-medium uppercase tracking-wide text-muted">
                  Goal
                </span>
              </div>
            </div>

            <div className="min-w-0">
              <p className="font-sans text-lg font-bold text-main tabular-nums">
                {data.minutes_this_week}
                <span className="ml-1 text-xs font-medium text-muted">
                  / {data.weekly_goal_minutes}m
                </span>
              </p>
              <p className="mt-0.5 text-xs text-muted tabular-nums">
                {goalMet ? "Weekly target reached" : `${remainingMinutes}m left this week`}
              </p>
            </div>
          </div>

          {/* Streak flame counter */}
          <div className="flex items-center gap-3.5 md:col-span-3 md:border-l md:border-border/80 md:pl-5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${
                data.current_streak_days > 0
                  ? "border-focus/35 bg-accent-subtle"
                  : "border-border bg-surface-2"
              }`}
            >
              <FlameIcon active={data.current_streak_days > 0} />
            </div>
            <div className="min-w-0">
              <p className="font-sans text-xl font-bold leading-tight text-main tabular-nums">
                {data.current_streak_days}{" "}
                <span className="text-sm font-semibold text-muted">
                  {data.current_streak_days === 1 ? "day" : "days"}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-muted tabular-nums">
                {data.current_streak_days > 0 ? "Current streak" : "Start a streak today"}
                {data.longest_streak_days > 0 ? ` · Best ${data.longest_streak_days}d` : ""}
              </p>
            </div>
          </div>

          {/* Pure CSS 7-day bar strip */}
          <div className="md:col-span-5 md:border-l md:border-border/80 md:pl-5">
            <div className="flex h-24 items-end justify-between gap-2">
              {data.last_7_days.map((entry, idx) => {
                const isToday = idx === data.last_7_days.length - 1;
                const { initial, shortLabel } = getDayMeta(entry.date);
                const barHeightPct =
                  entry.minutes > 0 ? Math.max(20, Math.round((entry.minutes / maxDayMinutes) * 100)) : 22;

                const barTone =
                  entry.minutes === 0
                    ? "bento-hatch border border-border/80"
                    : isToday
                    ? "bg-focus"
                    : "bg-primary";

                return (
                  <div
                    key={entry.date}
                    className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5 min-w-0"
                    title={`${shortLabel}: ${entry.minutes} min`}
                  >
                    <span className="text-[10px] font-semibold leading-none text-muted tabular-nums opacity-75 transition group-hover:opacity-100 group-hover:text-main">
                      {entry.minutes > 0 ? `${entry.minutes}m` : ""}
                    </span>
                    <div
                      className={`w-full max-w-[30px] rounded-full transition-all duration-300 group-hover:opacity-90 ${barTone}`}
                      style={{ height: `${barHeightPct}%` }}
                      role="img"
                      aria-label={`${shortLabel}: ${entry.minutes} minutes`}
                    />
                    <span
                      className={`text-[11px] leading-none ${
                        isToday ? "font-bold text-main" : "font-medium text-muted"
                      }`}
                    >
                      {initial}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
