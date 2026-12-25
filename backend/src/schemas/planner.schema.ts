import { z } from "zod";
import { paginationQuerySchema } from "./common";

export const courseKindSchema = z.enum(["theory", "problem_solving", "programming", "writing"]);
export const assessmentKindSchema = z.enum(["none", "quiz", "assignment", "midterm", "final"]);
export const sessionStatusSchema = z.enum([
  "planned",
  "in_progress",
  "completed",
  "partial",
  "missed",
  "rescheduled",
]);

// Query filter schema for listing study sessions.
export const listSessionsQuerySchema = paginationQuerySchema.extend({
  status: sessionStatusSchema.optional(),
  courseId: z.string().uuid().optional(),
});

// Query filter schema for listing personal materials.
export const listPersonalMaterialsQuerySchema = paginationQuerySchema.extend({
  courseId: z.string().uuid().optional(),
});

// Query filter schema for listing study tasks.
export const listTasksQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["pending", "completed", "overdue"]).optional(),
  courseId: z.string().uuid().optional(),
});

// Request body for creating a planned study session (supports target = "a:<uuid>" | "c:<uuid>" or raw IDs).
export const createSessionSchema = z.object({
  target: z.string().trim().optional(),
  title: z.string().trim().min(1, "Title is required").max(200),
  course_id: z.string().uuid().optional().nullable(),
  assignment_id: z.string().uuid().optional().nullable(),
  method_id: z.union([z.literal("auto"), z.coerce.number().int().positive()]).optional().nullable(),
  method_reason: z.string().trim().max(1000).optional().nullable(),
  confidence: z.coerce.number().int().min(1).max(5).optional().nullable(),
  planned_start: z.string().trim().min(1, "Planned start time is required"),
  planned_minutes: z.coerce.number().int().min(5).max(600).default(60),
});

// Request body for finishing a study session and optionally rating the study method.
export const finishSessionSchema = z.object({
  actual_minutes: z.coerce.number().int().min(0).max(1440),
  outcome: z.enum(["completed", "partial"]).default("completed"),
  notes: z.string().trim().max(10000).optional().nullable(),
  rating: z.coerce.number().int().min(1).max(5).optional().nullable(),
});

// Request body for rescheduling a planned or missed session.
export const rescheduleSessionSchema = z.object({
  planned_start: z.string().trim().min(1, "New start time is required"),
});

// Request body for attaching an existing course or personal material to a study session.
export const attachMaterialSchema = z
  .object({
    material_id: z.string().uuid().optional(),
    personal_material_id: z.string().uuid().optional(),
  })
  .refine(
    (data) => Boolean(data.material_id) !== Boolean(data.personal_material_id),
    { message: "Provide either material_id or personal_material_id" }
  );

// Request body for registering a private personal material upload and optionally linking it to a session.
export const createPersonalMaterialSchema = z.object({
  title: z.string().trim().min(1).max(200),
  file_path: z.string().trim().min(1).max(500),
  file_type: z.string().trim().max(120).optional().nullable(),
  course_id: z.string().uuid().optional().nullable(),
  session_id: z.string().uuid().optional().nullable(),
});

// Request body for the rule-based study method suggester.
export const suggestMethodSchema = z.object({
  courseKind: courseKindSchema.default("theory"),
  assessment: assessmentKindSchema.default("none"),
  daysLeft: z.coerce.number().int().min(0).max(3650).nullable().optional(),
  confidence: z.coerce.number().int().min(1).max(5).nullable().optional(),
  lastQuizScore: z.coerce.number().min(0).max(100).nullable().optional(),
  sessionMinutes: z.coerce.number().int().min(5).max(600),
  top: z.coerce.number().int().min(1).max(10).default(3),
});

// Request body for creating a personal study task.
export const createStudyTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  course_id: z.string().uuid().optional().nullable(),
  assignment_id: z.string().uuid().optional().nullable(),
  quiz_id: z.string().uuid().optional().nullable(),
  due_at: z.string().trim().optional().nullable(),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  est_minutes: z.coerce.number().int().min(5).max(1440).optional().nullable(),
  confidence: z.coerce.number().int().min(1).max(5).optional().nullable(),
});

// Request body for updating a personal study task.
export const updateStudyTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  due_at: z.string().trim().optional().nullable(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  est_minutes: z.coerce.number().int().min(5).max(1440).optional().nullable(),
  status: z.enum(["pending", "completed", "overdue"]).optional(),
  confidence: z.coerce.number().int().min(1).max(5).optional().nullable(),
});

// Request body for updating the student's planner preferences and weekly study goal.
export const upsertPreferencesSchema = z.object({
  remind_minutes: z.coerce.number().int().min(0).max(1440).default(15),
  daily_goal_min: z.coerce.number().int().min(10).max(1440).default(120),
  weekly_goal_min: z.coerce.number().int().min(10).max(10080).default(600),
  streaks_enabled: z.boolean().default(true),
  prefers_group: z.boolean().default(false),
});

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

// Query schema for listing weekly study availability slots.
export const listAvailabilityQuerySchema = paginationQuerySchema.extend({
  weekday: z.coerce.number().int().min(0).max(6).optional(),
});

// Request body for adding a weekly study availability slot.
export const createAvailabilitySchema = z
  .object({
    weekday: z.coerce.number().int().min(0).max(6),
    start_time: z.string().trim().regex(TIME_PATTERN, "Use HH:MM 24-hour format"),
    end_time: z.string().trim().regex(TIME_PATTERN, "Use HH:MM 24-hour format"),
  })
  .refine((data) => data.end_time > data.start_time, {
    message: "End time must be after start time",
  });

// Request body for generating or regenerating an automatic study plan.
export const generateStudyPlanSchema = z.object({
  horizon_days: z.coerce.number().int().min(3).max(60).default(14),
  daily_cap_min: z.coerce.number().int().min(30).max(720).optional(),
  block_minutes: z.coerce.number().int().min(25).max(120).default(45),
  trigger_reason: z.enum(["manual", "regenerate", "enrollment_change", "deadline_change"]).optional(),
});

// Request body for editing a study session (marks student_edited = true).
export const updateSessionSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  planned_start: z.string().trim().min(1).optional(),
  planned_minutes: z.coerce.number().int().min(5).max(600).optional(),
  notes: z.string().trim().max(10000).optional().nullable(),
});

// Query schema for department adherence endpoint.
export const departmentAdherenceQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
});


