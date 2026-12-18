import { Router } from "express";
import { requireActive, requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import {
  createAnnouncementSchema,
  listAnnouncementsQuerySchema,
  updateAnnouncementSchema,
} from "../schemas/announcement.schema";
import {
  createCourseAnnouncement,
  deleteAnnouncement,
  listCourseAnnouncements,
  updateAnnouncement,
} from "../controllers/announcement.controller";

const router = Router();

// Enrolled students, instructors, and admins can read course announcements via RLS.
router.get(
  "/courses/:id/announcements",
  requireAuth,
  requireActive,
  validate({ params: idParamSchema, query: listAnnouncementsQuerySchema }),
  listCourseAnnouncements
);

// Instructors and admins post, edit, and delete announcements.
router.post(
  "/courses/:id/announcements",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: createAnnouncementSchema }),
  createCourseAnnouncement
);
router.patch(
  "/announcements/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateAnnouncementSchema }),
  updateAnnouncement
);
router.delete(
  "/announcements/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteAnnouncement
);

export default router;
