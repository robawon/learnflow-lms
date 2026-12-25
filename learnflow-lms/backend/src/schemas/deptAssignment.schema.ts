import { z } from "zod";

export const workspaceQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
});

export const courseIdParamSchema = z.object({
  courseId: z.string().uuid(),
});

export const courseInstructorParamsSchema = z.object({
  courseId: z.string().uuid(),
  instructorId: z.string().uuid(),
});

export const courseStudentParamsSchema = z.object({
  courseId: z.string().uuid(),
  studentId: z.string().uuid(),
});

export const createDeptCourseSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(4000).optional().nullable(),
  category: z.string().trim().max(100).optional().nullable(),
  kind: z.enum(["theory", "problem_solving", "programming", "writing"]).default("theory"),
  instructorId: z.string().uuid(),
  departmentId: z.string().uuid().optional(),
  objectives: z.string().trim().max(2000).optional().nullable(),
  prerequisites: z.string().trim().max(2000).optional().nullable(),
});

export const assignInstructorSchema = z.object({
  instructorId: z.string().uuid(),
  role: z.enum(["owner", "co"]).default("co"),
});

export const assignStudentsSchema = z.object({
  mode: z.enum(["individual", "codes_csv", "year", "year_section"]),
  studentIds: z.array(z.string().uuid()).max(500).optional(),
  identifiers: z.array(z.string().trim().min(1).max(160)).max(500).optional(),
  studyYear: z.string().trim().min(1).max(40).optional(),
  section: z.string().trim().min(1).max(40).optional(),
});
