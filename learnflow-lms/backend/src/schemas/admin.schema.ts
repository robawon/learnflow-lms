import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Admin review decision schema; requires a non-empty note when decision is "rejected".
export const reviewApplicationSchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    note: z.string().trim().max(1000).optional().nullable(),
  })
  .refine(
    (data) => data.decision !== "rejected" || (data.note && data.note.trim().length >= 3),
    {
      message: "A rejection reason (at least 3 characters) is required when rejecting an application",
      path: ["note"],
    }
  );

// Query parameters for listing instructor applications.
export const listApplicationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["pending", "approved", "rejected", "all"]).default("all"),
});

// Query parameters for listing users in admin user management.
export const listUsersQuerySchema = paginationQuerySchema.extend({
  pageSize: z.coerce.number().int().min(1).max(500).default(100),
  role: z.enum(["student", "instructor", "admin", "all"]).default("all"),
  status: z.enum(["active", "suspended", "pending", "rejected", "all"]).default("all"),
});

export const adminRoleSchema = z.object({
  role: z.enum(["student", "instructor", "admin"]),
});

export const adminStatusSchema = z.object({
  status: z.enum(["active", "suspended"]),
});
