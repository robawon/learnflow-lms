import type { SupabaseClient } from "@supabase/supabase-js";
import {
  studyProgressRepository,
  type StudyProgressSessionRow,
} from "../repositories/studyProgress.repository";
import {
  DEFAULT_WEEKLY_GOAL_MINUTES,
  studyProgressSchema,
  type StudyProgress,
  type StudyProgressDay,
} from "../schemas/studyProgress.schema";
import { mapSupabaseError } from "../utils/errors";

const MS_PER_DAY = 86_400_000;

// Formats a UTC timestamp/date into YYYY-MM-DD.
function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Parses YYYY-MM-DD into a UTC midnight epoch timestamp so arithmetic ignores DST.
function parseUtcDayMs(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

// Shifts a UTC midnight timestamp by a whole number of days and formats as YYYY-MM-DD.
function formatUtcMs(dayMs: number): string {
  return toUtcDateKey(new Date(dayMs));
}

// Detects PostgREST "function not found" errors so the service can fall back cleanly before migration 11_study_streaks.sql is applied.
function isMissingRpcError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "PGRST202" || err.code === "42883") return true;
  const msg = (err.message ?? "").toLowerCase();
  return msg.includes("get_my_study_progress") && (msg.includes("does not exist") || msg.includes("could not find"));
}

// Pure calculation of streaks, UTC Monday-Sunday weekly minutes, and last 7 days strip.
export function computeStudyProgress(
  sessions: StudyProgressSessionRow[],
  weeklyGoalMinutes: number | null | undefined,
  now: Date = new Date()
): StudyProgress {
  const todayKey = toUtcDateKey(now);
  const todayMs = parseUtcDayMs(todayKey);

  // Aggregate daily minutes for completed or partial sessions (ignoring future-dated rows for streaks).
  const dailyMinutes = new Map<string, number>();
  for (const session of sessions) {
    if (session.status !== "completed" && session.status !== "partial") continue;
    const parsed = new Date(session.planned_start);
    if (Number.isNaN(parsed.getTime())) continue;

    const dateKey = toUtcDateKey(parsed);
    const mins = Math.max(0, Math.round(session.actual_minutes ?? 0));
    dailyMinutes.set(dateKey, (dailyMinutes.get(dateKey) ?? 0) + mins);
  }

  // Distinct study days up to and including today (sorted ascending).
  const studyDayKeys = Array.from(dailyMinutes.keys())
    .filter((key) => parseUtcDayMs(key) <= todayMs)
    .sort();
  const studyDaySet = new Set(studyDayKeys);

  // Current streak: start from today if studied today, otherwise from yesterday so today not yet studied keeps yesterday's streak alive.
  let currentStreak = 0;
  let cursorMs = studyDaySet.has(todayKey)
    ? todayMs
    : studyDaySet.has(formatUtcMs(todayMs - MS_PER_DAY))
    ? todayMs - MS_PER_DAY
    : null;

  while (cursorMs !== null && studyDaySet.has(formatUtcMs(cursorMs))) {
    currentStreak += 1;
    cursorMs -= MS_PER_DAY;
  }

  // Longest streak across all distinct study days up to today.
  let longestStreak = 0;
  let activeRun = 0;
  let prevDayMs: number | null = null;
  for (const key of studyDayKeys) {
    const dayMs = parseUtcDayMs(key);
    if (prevDayMs !== null && Math.round((dayMs - prevDayMs) / MS_PER_DAY) === 1) {
      activeRun += 1;
    } else {
      activeRun = 1;
    }
    if (activeRun > longestStreak) longestStreak = activeRun;
    prevDayMs = dayMs;
  }

  // Monday-to-Sunday window for the current UTC week.
  const utcDay = new Date(todayMs).getUTCDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
  const daysSinceMonday = (utcDay + 6) % 7;
  const weekStartMs = todayMs - daysSinceMonday * MS_PER_DAY;
  let minutesThisWeek = 0;
  for (let i = 0; i < 7; i += 1) {
    const dayKey = formatUtcMs(weekStartMs + i * MS_PER_DAY);
    minutesThisWeek += dailyMinutes.get(dayKey) ?? 0;
  }

  // Last 7 days (oldest -> newest ending on today).
  const last7Days: StudyProgressDay[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const date = formatUtcMs(todayMs - i * MS_PER_DAY);
    last7Days.push({
      date,
      minutes: dailyMinutes.get(date) ?? 0,
    });
  }

  const resolvedGoal =
    typeof weeklyGoalMinutes === "number" && Number.isFinite(weeklyGoalMinutes) && weeklyGoalMinutes > 0
      ? Math.round(weeklyGoalMinutes)
      : DEFAULT_WEEKLY_GOAL_MINUTES;

  return {
    current_streak_days: currentStreak,
    longest_streak_days: longestStreak,
    minutes_this_week: minutesThisWeek,
    weekly_goal_minutes: resolvedGoal,
    last_7_days: last7Days,
  };
}

export class StudyProgressService {
  // Returns the authenticated student's study streak and weekly goal progress via RPC (with repository fallback).
  async getMyStudyProgress(supabase: SupabaseClient, studentId: string): Promise<StudyProgress> {
    const rpcRes = await studyProgressRepository.getProgressViaRpc(supabase);
    if (!rpcRes.error && rpcRes.data) {
      return studyProgressSchema.parse(rpcRes.data);
    }

    if (rpcRes.error && !isMissingRpcError(rpcRes.error)) {
      throw mapSupabaseError(rpcRes.error, "Failed to load study progress");
    }

    const [sessionsRes, prefsRes] = await Promise.all([
      studyProgressRepository.listCompletedOrPartialSessions(supabase, studentId),
      studyProgressRepository.getWeeklyGoalMinutes(supabase, studentId),
    ]);

    if (sessionsRes.error) {
      throw mapSupabaseError(sessionsRes.error, "Failed to load study sessions");
    }
    if (prefsRes.error) {
      throw mapSupabaseError(prefsRes.error, "Failed to load planner preferences");
    }

    const computed = computeStudyProgress(
      (sessionsRes.data ?? []) as StudyProgressSessionRow[],
      (prefsRes.data as { weekly_goal_min?: number | null } | null)?.weekly_goal_min
    );

    return studyProgressSchema.parse(computed);
  }
}

export const studyProgressService = new StudyProgressService();
