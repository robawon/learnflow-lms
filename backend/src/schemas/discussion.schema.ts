import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Query parameters for listing course or study group discussions.
export const listDiscussionsQuerySchema = paginationQuerySchema.extend({
  reportedOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

// Payload to create a new discussion post or threaded reply.
export const createDiscussionPostSchema = z.object({
  body: z.string().trim().min(1, "Post message cannot be empty").max(5000),
  parent_id: z.string().uuid().optional().nullable(),
});

// Payload to edit a post body or clear a report flag (moderation).
export const updateDiscussionPostSchema = z.object({
  body: z.string().trim().min(1).max(5000).optional(),
  reported: z.boolean().optional(),
});
