import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Query parameters for listing course announcements.
export const listAnnouncementsQuerySchema = paginationQuerySchema;

// Payload to create a course announcement.
export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(200),
  body: z.string().trim().max(5000).optional().nullable(),
});

// Payload to update an existing announcement.
export const updateAnnouncementSchema = createAnnouncementSchema.partial();
