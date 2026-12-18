import { z } from "zod";

export const storageBucketSchema = z.enum([
  "course-materials",
  "submissions",
  "personal-materials",
  "instructor-cvs",
  "avatars",
]);

export const signedUploadSchema = z.object({
  bucket: storageBucketSchema,
  fileName: z.string().trim().min(1).max(255),
  courseId: z.string().uuid().optional(),
  assignmentId: z.string().uuid().optional(),
});

export const signedDownloadSchema = z.object({
  bucket: storageBucketSchema,
  path: z.string().trim().min(1).max(500),
  expiresIn: z.coerce.number().int().min(60).max(86400).default(3600),
});
