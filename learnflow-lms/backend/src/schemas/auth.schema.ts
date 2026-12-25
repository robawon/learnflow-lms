import { z } from "zod";

export const loginByIdentifierSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(2, "Enter your institutional ID or email")
    .max(200),
  password: z.string().min(1, "Enter your password").max(200),
});
