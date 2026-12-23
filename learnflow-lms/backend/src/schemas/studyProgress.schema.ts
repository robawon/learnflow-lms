import { z } from "zod";

export const DEFAULT_WEEKLY_GOAL_MINUTES = 600;

export const studyProgressDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  minutes: z.number().int().min(0),
});

export const studyProgressSchema = z.object({
  current_streak_days: z.number().int().min(0),
  longest_streak_days: z.number().int().min(0),
  minutes_this_week: z.number().int().min(0),
  weekly_goal_minutes: z.number().int().min(1),
  last_7_days: z.array(studyProgressDaySchema).length(7),
});

export type StudyProgressDay = z.infer<typeof studyProgressDaySchema>;
export type StudyProgress = z.infer<typeof studyProgressSchema>;
