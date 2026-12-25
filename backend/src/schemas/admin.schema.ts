import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Query parameters for listing users in admin user management.
export const listUsersQuerySchema = paginationQuerySchema.extend({
  pageSize: z.coerce.number().int().min(1).max(500).default(100),
  role: z.enum(["student", "instructor", "department_head", "admin", "all"]).default("all"),
  status: z.enum(["active", "suspended", "pending", "rejected", "all"]).default("all"),
});

export const adminRoleSchema = z.object({
  role: z.enum(["student", "instructor", "department_head", "admin"]),
});

export const adminStatusSchema = z.object({
  status: z.enum(["active", "suspended"]),
});

export const adminDepartmentAssignSchema = z.object({
  department_id: z.string().uuid().nullable(),
});

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(2, "Department name must be at least 2 characters").max(120),
  code: z
    .string()
    .trim()
    .min(2, "Department code must be 2–16 characters")
    .max(16)
    .regex(/^[A-Za-z0-9_-]+$/, "Code may only contain letters, numbers, hyphens, and underscores"),
});

export const updateDepartmentSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    code: z
      .string()
      .trim()
      .min(2)
      .max(16)
      .regex(/^[A-Za-z0-9_-]+$/, "Code may only contain letters, numbers, hyphens, and underscores")
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.code !== undefined, {
    message: "Provide at least a name or code to update",
  });

export const listAuditLogQuerySchema = paginationQuerySchema.extend({
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  entityType: z.string().trim().max(64).optional(),
  action: z.string().trim().max(64).optional(),
});
