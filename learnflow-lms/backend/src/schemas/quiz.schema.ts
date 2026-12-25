import { z } from "zod";
import { paginationQuerySchema } from "./common";

export const QUESTION_TYPES = [
  "single_choice",
  "multi_select",
  "true_false",
  "short_answer",
  "numeric",
  "essay",
  "matching",
] as const;

export const SHOW_RESULTS_MODES = ["immediately", "after_due", "manual"] as const;

export const INTEGRITY_EVENT_TYPES = [
  "tab_hidden",
  "window_blur",
  "copy",
  "paste",
  "fullscreen_exit",
] as const;

// Query schema for listing quizzes in a course.
export const listQuizzesQuerySchema = paginationQuerySchema;

// Payload to create a quiz or exam for a course.
export const createQuizSchema = z.object({
  lesson_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2, "Quiz title must be at least 2 characters").max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  instructions: z.string().trim().max(4000).optional().nullable(),
  opens_at: z.string().optional().nullable(),
  due_at: z.string().optional().nullable(),
  duration_min: z.coerce.number().int().min(1).max(600).optional().nullable(),
  pass_score: z.coerce.number().min(0).max(100).default(50),
  max_attempts: z.coerce.number().int().min(1).max(50).default(1),
  shuffle: z.boolean().default(true),
  shuffle_options: z.boolean().default(true),
  pool_size: z.coerce.number().int().min(1).max(500).optional().nullable(),
  show_results_mode: z.enum(SHOW_RESULTS_MODES).default("immediately"),
  require_fullscreen: z.boolean().default(false),
  track_integrity: z.boolean().default(false),
});

// Payload to update an existing quiz.
export const updateQuizSchema = createQuizSchema.partial().extend({
  release_results: z.boolean().optional(),
});

// Option input when creating choice-based questions.
const quizOptionInputSchema = z.object({
  label: z.string().trim().min(1, "Option text is required").max(500),
  is_correct: z.boolean().default(false),
});

const matchingPairSchema = z.object({
  left: z.string().trim().min(1, "Left prompt is required").max(400),
  right: z.string().trim().min(1, "Right match is required").max(400),
});

const questionBaseSchema = z.object({
  prompt: z.string().trim().min(2, "Question prompt is required").max(4000),
  question_type: z.enum(QUESTION_TYPES).default("single_choice"),
  position: z.coerce.number().int().min(0).optional(),
  points: z.coerce.number().min(0).max(1000).default(1),
  explanation: z.string().trim().max(2000).optional().nullable(),
  topic: z.string().trim().max(120).optional().nullable(),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  options: z.array(quizOptionInputSchema).max(10).optional().default([]),
  answer_key: z
    .object({
      value: z.union([z.boolean(), z.number()]).optional(),
      tolerance: z.coerce.number().min(0).optional(),
      unit: z.string().trim().max(40).optional().nullable(),
      accepted: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
      case_sensitive: z.boolean().optional(),
      match_mode: z.enum(["exact", "contains"]).optional(),
      rubric: z.string().trim().max(2000).optional().nullable(),
      max_words: z.coerce.number().int().min(1).max(10000).optional().nullable(),
      pairs: z.array(matchingPairSchema).max(20).optional(),
    })
    .optional()
    .default({}),
});

function validateQuestionPayload(
  data: z.infer<typeof questionBaseSchema>,
  ctx: z.RefinementCtx
) {
  switch (data.question_type) {
    case "single_choice": {
      if (data.options.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Provide at least 2 options",
          path: ["options"],
        });
      }
      const correctCount = data.options.filter((o) => o.is_correct).length;
      if (correctCount !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select exactly one correct option for single-choice questions",
          path: ["options"],
        });
      }
      break;
    }
    case "multi_select": {
      if (data.options.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Provide at least 2 options",
          path: ["options"],
        });
      }
      if (!data.options.some((o) => o.is_correct)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select at least one correct option",
          path: ["options"],
        });
      }
      break;
    }
    case "true_false": {
      const hasOpts = data.options.length === 2 && data.options.filter((o) => o.is_correct).length === 1;
      const hasKey = typeof data.answer_key?.value === "boolean";
      if (!hasOpts && !hasKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Choose True or False as the correct answer",
          path: ["answer_key"],
        });
      }
      break;
    }
    case "numeric": {
      if (typeof data.answer_key?.value !== "number" || Number.isNaN(data.answer_key.value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Provide a numeric target answer",
          path: ["answer_key", "value"],
        });
      }
      break;
    }
    case "matching": {
      if (!data.answer_key?.pairs || data.answer_key.pairs.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Provide at least 2 matching pairs",
          path: ["answer_key", "pairs"],
        });
      }
      break;
    }
    default:
      // short_answer (accepted list optional — falls back to manual grading) and essay
      break;
  }
}

export const createQuizQuestionSchema = questionBaseSchema.superRefine(validateQuestionPayload);
export const updateQuizQuestionSchema = questionBaseSchema.superRefine(validateQuestionPayload);

// Autosave a single answer while attempt is in progress.
export const saveQuizAnswerSchema = z.object({
  question_id: z.string().uuid(),
  option_id: z.string().uuid().nullable().optional(),
  response_json: z.record(z.string(), z.unknown()).optional().default({}),
});

// Payload when a student submits answers for an active quiz attempt.
export const submitQuizAttemptSchema = z.object({
  answers: z
    .array(
      z.object({
        question_id: z.string().uuid(),
        option_id: z.string().uuid().nullable().optional(),
        response_json: z.record(z.string(), z.unknown()).optional().default({}),
      })
    )
    .default([]),
});

// Integrity event logging during an active exam attempt.
export const logIntegrityEventSchema = z.object({
  event_type: z.enum(INTEGRITY_EVENT_TYPES),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
});

// Instructor/admin accommodation upsert per (quiz_id, student_id).
export const upsertAccommodationSchema = z.object({
  student_id: z.string().uuid(),
  extra_minutes: z.coerce.number().int().min(0).max(360).default(0),
  extra_attempts: z.coerce.number().int().min(0).max(20).default(0),
  extended_due_at: z.string().optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
});

export const accommodationStudentParamSchema = z.object({
  id: z.string().uuid(),
  studentId: z.string().uuid(),
});

// Manual grading / override payload for one attempt.
export const manualGradeAttemptSchema = z.object({
  grades: z
    .array(
      z.object({
        question_id: z.string().uuid(),
        earned_points: z.coerce.number().min(0).max(1000),
        feedback: z.string().trim().max(2000).optional().nullable(),
      })
    )
    .min(1, "Provide at least one graded item"),
});
