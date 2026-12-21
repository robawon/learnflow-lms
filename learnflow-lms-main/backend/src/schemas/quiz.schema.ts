import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Query schema for listing quizzes in a course.
export const listQuizzesQuerySchema = paginationQuerySchema;

// Payload to create a quiz for a course.
export const createQuizSchema = z.object({
  lesson_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2, "Quiz title must be at least 2 characters").max(200),
  opens_at: z.string().optional().nullable(),
  due_at: z.string().optional().nullable(),
  duration_min: z.coerce.number().int().min(1).max(600).optional().nullable(),
  pass_score: z.coerce.number().min(0).max(100).default(50),
  max_attempts: z.coerce.number().int().min(1).max(20).default(1),
  shuffle: z.boolean().default(true),
});

// Payload to update an existing quiz.
export const updateQuizSchema = createQuizSchema.partial();

// Option input when creating a quiz question.
const quizOptionInputSchema = z.object({
  label: z.string().trim().min(1, "Option text is required").max(500),
  is_correct: z.boolean().default(false),
});

// Payload to add a multiple-choice question with 2 to 6 options.
export const createQuizQuestionSchema = z
  .object({
    prompt: z.string().trim().min(2, "Question prompt is required").max(2000),
    position: z.coerce.number().int().min(0).optional(),
    options: z.array(quizOptionInputSchema).min(2, "Provide at least 2 options").max(6),
  })
  .refine((data) => data.options.some((o) => o.is_correct), {
    message: "Select at least one correct option",
  });

// Payload when a student submits answers for an active quiz attempt.
export const submitQuizAttemptSchema = z.object({
  answers: z
    .array(
      z.object({
        question_id: z.string().uuid(),
        option_id: z.string().uuid().nullable(),
      })
    )
    .default([]),
});
