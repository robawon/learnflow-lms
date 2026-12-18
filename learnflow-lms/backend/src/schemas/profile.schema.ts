import { z } from "zod";

// Updates editable profile fields (never role, status, or requested_role).
export const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2, "Full name must be at least 2 characters").max(120).optional(),
  bio: z.string().trim().max(1500).optional().nullable(),
  department: z.string().trim().max(120).optional().nullable(),
  study_year: z.string().trim().max(60).optional().nullable(),
  avatar_url: z.string().trim().max(500).optional().nullable(),
});

// Attaches or replaces the CV storage path on a pending instructor application.
export const updateApplicationCvSchema = z.object({
  cv_path: z.string().trim().min(3).max(500),
});

// Reapplication payload for rejected instructor applicants.
export const reapplyInstructorSchema = z.object({
  institution: z.string().trim().min(2, "Institution is required").max(200),
  department: z.string().trim().min(2, "Department is required").max(150),
  qualifications: z.string().trim().min(3, "Field or qualifications required").max(500),
  bio: z.string().trim().min(10, "Short bio must be at least 10 characters").max(2000),
  reason: z.string().trim().max(1500).optional().nullable(),
  cv_path: z.string().trim().max(500).optional().nullable(),
});
