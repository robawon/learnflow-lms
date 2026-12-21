import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Query parameters for listing assignments for a student or course.
export const listAssignmentsQuerySchema = paginationQuerySchema.extend({
  courseId: z.string().uuid().optional(),
});

// Payload to create a new assignment in a course.
export const createAssignmentSchema = z.object({
  course_id: z.string().uuid(),
  title: z.string().trim().min(1, "Title is required").max(200),
  instructions: z.string().trim().max(5000).optional().nullable(),
  due_at: z.string().min(1, "Due date is required"),
  max_score: z.coerce.number().int().min(1).max(10000).default(100),
  allow_resubmit: z.boolean().default(false),
});

// Payload to update an existing assignment.
export const updateAssignmentSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  instructions: z.string().trim().max(5000).optional().nullable(),
  due_at: z.string().min(1).optional(),
  max_score: z.coerce.number().int().min(1).max(10000).optional(),
  allow_resubmit: z.boolean().optional(),
});

// Payload for a student submitting an assignment.
export const submissionSchema = z.object({
  text_answer: z.string().trim().max(20000).optional().nullable(),
  file_path: z.string().trim().max(500).optional().nullable(),
});

// Payload for an instructor grading a submission.
export const gradeSchema = z.object({
  score: z.coerce.number().min(0),
  feedback: z.string().trim().max(5000).optional().nullable(),
});
