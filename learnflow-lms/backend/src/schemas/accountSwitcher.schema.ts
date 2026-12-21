import { z } from "zod";

// Validates payload for linking an existing LearnFlow account using its current credentials.
export const linkAccountSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(254),
  password: z.string().min(1, "Password is required.").max(200),
});

// Validates payload for switching into a verified linked account by re-verifying its current password.
export const switchAccountSchema = z.object({
  linkedUserId: z.string().uuid("Invalid linked account ID."),
  password: z.string().min(1, "Password is required.").max(200),
});

// Validates payload for live credential-verified account switching without requiring saved DB links.
export const directSwitchSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(254),
  password: z.string().min(1, "Password is required.").max(200),
});

// Validates path parameter for unlinking a linked account.
export const linkedUserIdParamSchema = z.object({
  linkedUserId: z.string().uuid("Invalid linked account ID."),
});
