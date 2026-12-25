import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import { listEnrollmentsQuerySchema, updateEnrollmentStatusSchema } from "../schemas/enrollment.schema";
import {
  enrollInCourse,
  listCourseEnrollments,
  listMyEnrollments,
  markLessonComplete,
  removeEnrollment,
  unmarkLessonComplete,
  updateEnrollmentStatus,
  withdrawFromCourse,
} from "../controllers/enrollment.controller";

const router = Router();

// Student enrollment & lesson completion routes (require active student role)
router.post(
  "/courses/:id/enroll",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  enrollInCourse
);
router.delete(
  "/courses/:id/enroll",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  withdrawFromCourse
);
router.get(
  "/me/enrollments",
  requireAuth,
  requireRole("student"),
  validate({ query: listEnrollmentsQuerySchema }),
  listMyEnrollments
);
router.post(
  "/lessons/:id/complete",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  markLessonComplete
);
router.delete(
  "/lessons/:id/complete",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  unmarkLessonComplete
);

// Instructor / Department Head / Admin enrollment management routes
router.get(
  "/courses/:id/enrollments",
  requireAuth,
  requireRole("instructor", "department_head", "admin"),
  validate({ params: idParamSchema, query: listEnrollmentsQuerySchema }),
  listCourseEnrollments
);
router.patch(
  "/enrollments/:id",
  requireAuth,
  requireRole("instructor", "department_head", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateEnrollmentStatusSchema }),
  updateEnrollmentStatus
);
router.delete(
  "/enrollments/:id",
  requireAuth,
  requireRole("department_head", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  removeEnrollment
);

export default router;
