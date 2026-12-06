import { z } from "zod";

// Validates a UUID route parameter named :id.
export const idParamSchema = z.object({
  id: z.string().uuid("Invalid ID format"),
});
