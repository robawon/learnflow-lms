import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Query schema for listing student certificates.
export const listCertificatesQuerySchema = paginationQuerySchema;

// Route parameter schema for public certificate verification code.
export const certificateCodeParamSchema = z.object({
  code: z.string().trim().min(4).max(64),
});
