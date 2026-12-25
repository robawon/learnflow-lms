import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import { authRateLimiter, writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { updateProfileSchema } from "../schemas/profile.schema";
import { ensureMyProfile, getMe, updateMe } from "../controllers/profile.controller"

const router = Router();

// Profile routes (accessible by authenticated users regardless of status so suspended users can inspect status).
// Legacy self-service instructor reapplication and CV endpoints were removed when self-registration was disabled.
router.get("/", requireAuth, getMe);
router.post("/ensure-profile", requireAuth, authRateLimiter, ensureMyProfile);
router.patch("/", requireAuth, writeRateLimiter, validate({ body: updateProfileSchema }), updateMe);

export default router;
