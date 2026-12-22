import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import { authRateLimiter, writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import {
  reapplyInstructorSchema,
  updateApplicationCvSchema,
  updateProfileSchema,
} from "../schemas/profile.schema";
import { ensureMyProfile, getMe, updateMe } from "../controllers/profile.controller";
import {
  attachApplicationCv,
  getMyApplication,
  reapplyInstructor,
} from "../controllers/instructorApplication.controller";
import { getMyStudyProgress } from "../controllers/studyProgress.controller";

const router = Router();

// Profile routes (accessible by authenticated users regardless of status so pending/rejected/suspended users can inspect status).
router.get("/", requireAuth, getMe);
router.post("/ensure-profile", requireAuth, authRateLimiter, ensureMyProfile);
router.patch("/", requireAuth, writeRateLimiter, validate({ body: updateProfileSchema }), updateMe);

// Instructor application status, CV attachment, and reapplication routes.
router.get("/instructor-application", requireAuth, getMyApplication);
router.patch(
  "/instructor-application/cv",
  requireAuth,
  authRateLimiter,
  validate({ body: updateApplicationCvSchema }),
  attachApplicationCv
);
router.post(
  "/instructor-application/reapply",
  requireAuth,
  authRateLimiter,
  validate({ body: reapplyInstructorSchema }),
  reapplyInstructor
);

// Student-only study streak and weekly goal progress.
router.get("/study-progress", requireAuth, requireRole("student"), getMyStudyProgress);

export default router;
