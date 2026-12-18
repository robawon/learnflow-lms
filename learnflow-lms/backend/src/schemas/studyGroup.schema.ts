import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Query parameters for listing accessible study groups.
export const listStudyGroupsQuerySchema = paginationQuerySchema.extend({
  courseId: z.string().uuid().optional(),
  mineOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

// Payload to create a new peer study group.
export const createStudyGroupSchema = z.object({
  name: z.string().trim().min(2, "Group name must be at least 2 characters").max(120),
  goal: z.string().trim().max(1000).optional().nullable(),
  course_id: z.string().uuid().optional().nullable(),
});
