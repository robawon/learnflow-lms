import { Router, Response } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { badRequest } from "../utils/errors";

const router = Router();

const signedUploadSchema = z.object({
  bucket: z.enum(["course-materials", "submissions", "personal-materials"]),
  path: z.string().min(1),
});

// Creates a signed upload URL in Supabase Storage so the browser can upload directly.
router.post("/signed-upload", requireAuth, validate({ body: signedUploadSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { bucket, path } = req.body;
    const { data, error } = await req.supabase!.storage
      .from(bucket)
      .createSignedUploadUrl(path);

    if (error || !data) {
      throw badRequest(error?.message ?? "Could not create signed upload URL");
    }

    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

export default router;
