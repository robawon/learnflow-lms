import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Query parameters for public course catalog listing.
export const listCoursesQuerySchema = paginationQuerySchema.extend({
  category: z.string().trim().max(100).optional(),
  sort: z.enum(["newest", "oldest", "title"]).default("newest"),
});

export const createCourseSchema = z.object({
  title: z.string().trim().min(2, "Course title must be at least 2 characters").max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  category: z.string().trim().max(100).optional().nullable(),
  kind: z.enum(["theory", "problem_solving", "programming", "writing"]).default("theory"),
  objectives: z.string().trim().max(3000).optional().nullable(),
  prerequisites: z.string().trim().max(3000).optional().nullable(),
  enrollment: z.enum(["open", "approval", "restricted"]).default("open"),
  min_quiz_score: z.coerce.number().min(0).max(100).default(50),
});

export const updateCourseSchema = createCourseSchema.partial();

export const courseStatusSchema = z.object({
  status: z.enum(["draft", "published", "archived"]),
});

export const moduleSchema = z.object({
  title: z.string().trim().min(1).max(200),
  position: z.coerce.number().int().min(0).optional(),
});

export const updateModuleSchema = moduleSchema.partial();

export const lessonSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().optional().nullable(),
  position: z.coerce.number().int().min(0).optional(),
  required: z.boolean().default(true),
});

export const updateLessonSchema = lessonSchema.partial();

export const createMaterialSchema = z.object({
  module_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1).max(200),
  file_path: z.string().trim().min(3).max(500),
  file_type: z.string().trim().max(120).optional().nullable(),
});

// Query parameters for filtered gradebook CSV export.
export const gradebookExportQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  year: z.string().trim().max(100).optional(),
  section: z.string().trim().max(100).optional(),
  completion: z.enum(["all", "completed", "incomplete", "missing", "ungraded"]).default("all"),
});
