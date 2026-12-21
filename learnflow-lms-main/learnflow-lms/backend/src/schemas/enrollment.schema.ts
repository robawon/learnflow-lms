import { z } from "zod";
import { paginationQuerySchema } from "./common";

export const updateEnrollmentStatusSchema = z.object({
  status: z.enum(["active", "pending"]),
});

export const listEnrollmentsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["pending", "active", "withdrawn", "completed", "all"]).default("all"),
});
