import { z } from "zod";

// Validates a UUID route parameter named :id.
export const idParamSchema = z.object({
  id: z.string().uuid("Invalid ID format"),
});

// Standard pagination and search query parameters for list endpoints.
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(200).optional(),
});
