import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { signedDownloadSchema, signedUploadSchema } from "../schemas/file.schema";
import { createSignedDownload, createSignedUpload } from "../controllers/file.controller";

const router = Router();

// Signed upload URL with server-controlled path prefix (supports pending instructors for CV & avatar uploads).
router.post(
  "/signed-upload",
  requireAuth,
  writeRateLimiter,
  validate({ body: signedUploadSchema }),
  createSignedUpload
);

// Signed download URL for authorized private storage objects.
router.post(
  "/signed-download",
  requireAuth,
  validate({ body: signedDownloadSchema }),
  createSignedDownload
);

export default router;
