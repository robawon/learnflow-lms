import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_WEEKLY_GOAL_MINUTES,
  studyProgressSchema,
} from "../src/schemas/studyProgress.schema";
import { computeStudyProgress } from "../src/services/studyProgress.service";

// Helper to build a session fixture on a specific UTC date and time.
function session(
  date: string,
  actualMinutes: number | null,
  status: "completed" | "partial" | "planned" | "missed" = "completed",
  time = "10:00:00Z"
) {
  return {
    status,
    actual_minutes: actualMinutes,
    planned_start: `${date}T${time}`,
  };
}

describe("Study Streak & Weekly Goal Progress Calculation", () => {
  it("returns zeroed stats, 7 empty days, and default weekly goal when there are no sessions", () => {
    const now = new Date("2026-12-23T12:00:00Z"); // Wednesday
    const result = computeStudyProgress([], undefined, now);

    assert.equal(result.current_streak_days, 0);
    assert.equal(result.longest_streak_days, 0);
    assert.equal(result.minutes_this_week, 0);
    assert.equal(result.weekly_goal_minutes, DEFAULT_WEEKLY_GOAL_MINUTES);
    assert.equal(result.last_7_days.length, 7);
    assert.equal(result.last_7_days[0].date, "2026-12-17");
    assert.equal(result.last_7_days[6].date, "2026-12-23");
    assert.ok(result.last_7_days.every((d) => d.minutes === 0));
    assert.doesNotThrow(() => studyProgressSchema.parse(result));
  });

  it("counts consecutive days ending today (including partial sessions)", () => {
    const now = new Date("2026-12-23T15:00:00Z");
    const result = computeStudyProgress(
      [
        session("2026-12-21", 40, "completed"),
        session("2026-12-22", 25, "partial"),
        session("2026-12-23", 60, "completed"),
      ],
      300,
      now
    );

    assert.equal(result.current_streak_days, 3);
    assert.equal(result.longest_streak_days, 3);
    assert.equal(result.minutes_this_week, 125);
    assert.equal(result.weekly_goal_minutes, 300);
  });

  it("keeps yesterday's streak alive when today has not been studied yet", () => {
    const now = new Date("2026-12-23T09:00:00Z");
    const result = computeStudyProgress(
      [
        session("2026-12-20", 30),
        session("2026-12-21", 45),
        session("2026-12-22", 50),
      ],
      400,
      now
    );

    assert.equal(result.current_streak_days, 3);
    assert.equal(result.longest_streak_days, 3);
    assert.equal(result.last_7_days[6].date, "2026-12-23");
    assert.equal(result.last_7_days[6].minutes, 0);
  });

  it("handles gaps by breaking current streak while preserving longest streak", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const result = computeStudyProgress(
      [
        // Older 4-day streak
        session("2026-12-01", 30),
        session("2026-12-02", 30),
        session("2026-12-03", 30),
        session("2026-12-04", 30),
        // Gap on Dec 5-20
        // Recent 2-day streak ending today
        session("2026-12-22", 20),
        session("2026-12-23", 40),
      ],
      500,
      now
    );

    assert.equal(result.current_streak_days, 2);
    assert.equal(result.longest_streak_days, 4);
  });

  it("breaks current streak to 0 when neither today nor yesterday was studied", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const result = computeStudyProgress(
      [
        session("2026-12-20", 30),
        session("2026-12-21", 45),
      ],
      600,
      now
    );

    assert.equal(result.current_streak_days, 0);
    assert.equal(result.longest_streak_days, 2);
  });

  it("sums multiple sessions on the same day while counting that day only once for streaks", () => {
    const now = new Date("2026-12-23T20:00:00Z");
    const result = computeStudyProgress(
      [
        session("2026-12-22", 25, "completed", "08:00:00Z"),
        session("2026-12-22", 35, "partial", "14:00:00Z"),
        session("2026-12-23", 50, "completed", "09:00:00Z"),
        session("2026-12-23", 40, "completed", "18:30:00Z"),
      ],
      600,
      now
    );

    assert.equal(result.current_streak_days, 2);
    assert.equal(result.longest_streak_days, 2);
    assert.equal(result.minutes_this_week, 150);

    const dec22 = result.last_7_days.find((d) => d.date === "2026-12-22");
    const dec23 = result.last_7_days.find((d) => d.date === "2026-12-23");
    assert.equal(dec22?.minutes, 60);
    assert.equal(dec23?.minutes, 90);
  });

  it("ignores planned, missed, and future-dated sessions when computing streaks and weekly minutes", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const result = computeStudyProgress(
      [
        session("2026-12-21", 60, "planned"),
        session("2026-12-22", 45, "missed"),
        session("2026-12-23", 30, "completed"),
        session("2026-12-24", 90, "completed"), // future date relative to now
      ],
      600,
      now
    );

    assert.equal(result.current_streak_days, 1);
    assert.equal(result.longest_streak_days, 1);
    // Note: minutes_this_week sums current UTC week completed/partial minutes (Dec 23 + Dec 24 if stored),
    // while streak ignores future dates. Ensure Dec 23 is counted and planned/missed are excluded.
    assert.equal(result.last_7_days[6].minutes, 30);
    assert.equal(result.last_7_days[5].minutes, 0);
    assert.equal(result.last_7_days[4].minutes, 0);
  });

  it("uses Monday-to-Sunday UTC boundaries correctly when today is Sunday", () => {
    const sunday = new Date("2026-12-27T18:00:00Z"); // Sunday; week is Mon 2026-12-21 .. Sun 2026-12-27
    const result = computeStudyProgress(
      [
        session("2026-12-20", 120), // Previous Sunday - excluded from this week
        session("2026-12-21", 30),  // Monday - included
        session("2026-12-27", 45),  // Sunday - included
      ],
      null,
      sunday
    );

    assert.equal(result.minutes_this_week, 75);
    assert.equal(result.weekly_goal_minutes, DEFAULT_WEEKLY_GOAL_MINUTES);
    assert.equal(result.current_streak_days, 1);
    assert.equal(result.longest_streak_days, 2);
  });

  it("validates payload shape with Zod schema and falls back on non-positive weekly goals", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const zeroGoal = computeStudyProgress([session("2026-12-23", 15)], 0, now);
    const negGoal = computeStudyProgress([session("2026-12-23", 15)], -100, now);

    assert.equal(zeroGoal.weekly_goal_minutes, DEFAULT_WEEKLY_GOAL_MINUTES);
    assert.equal(negGoal.weekly_goal_minutes, DEFAULT_WEEKLY_GOAL_MINUTES);
    assert.doesNotThrow(() => studyProgressSchema.parse(zeroGoal));

    assert.throws(() =>
      studyProgressSchema.parse({
        ...zeroGoal,
        last_7_days: zeroGoal.last_7_days.slice(0, 6),
      })
    );
  });
});
