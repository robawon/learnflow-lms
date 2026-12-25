import { z } from "zod";
import { paginationQuerySchema } from "./common";

export const accountRequestRowInputSchema = z.object({
  full_name: z.string().trim().min(2, "Full name is required").max(160),
  contact_email: z
    .string()
    .trim()
    .email("Enter a valid contact email")
    .max(200)
    .optional()
    .or(z.literal(""))
    .nullable(),
  study_year: z.string().trim().max(32).optional().nullable(),
  section: z.string().trim().max(32).optional().nullable(),
  role: z.enum(["student", "instructor", "department_head"]).optional(),
});

export const createAccountRequestSchema = z.object({
  department_id: z.string().uuid().optional(),
  role: z.enum(["student", "instructor", "department_head"]),
  note: z.string().trim().max(1000).optional().nullable(),
  rows: z
    .array(accountRequestRowInputSchema)
    .min(1, "Add at least one person")
    .max(200, "Maximum 200 rows per request"),
});

export const listAccountRequestsQuerySchema = paginationQuerySchema.extend({
  status: z
    .enum(["pending", "processing", "completed", "partially_completed", "rejected", "all"])
    .default("all"),
});

export const rejectAccountRequestSchema = z.object({
  note: z.string().trim().min(3, "Provide a reason for rejection").max(1000),
});

export const provisionDirectAccountsSchema = z.object({
  department_id: z.string().uuid().nullable().optional(),
  role: z.enum(["student", "instructor", "department_head", "admin"]),
  rows: z
    .array(accountRequestRowInputSchema)
    .min(1, "Add at least one account")
    .max(200, "Maximum 200 accounts per batch"),
});
