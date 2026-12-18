import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema, paginationQuerySchema } from "../schemas/common";
import {
  adminRoleSchema,
  adminStatusSchema,
  listApplicationsQuerySchema,
  listUsersQuerySchema,
  reviewApplicationSchema,
} from "../schemas/admin.schema";
import {
  listCoursesAdmin,
  listReportedPostsAdmin,
  listUsersAdmin,
  setUserRoleAdmin,
  setUserStatusAdmin,
} from "../controllers/admin.controller";
import {
  countPendingApplicationsAdmin,
  getApplicationDetailAdmin,
  listApplicationsAdmin,
  reviewApplicationAdmin,
} from "../controllers/instructorApplication.controller";

const router = Router();

// All /admin routes require an active admin account.
router.use(requireAuth, requireRole("admin"));

// User management
router.get("/users", validate({ query: listUsersQuerySchema }), listUsersAdmin);
router.patch(
  "/users/:id/role",
  writeRateLimiter,
  validate({ params: idParamSchema, body: adminRoleSchema }),
  setUserRoleAdmin
);
router.patch(
  "/users/:id/status",
  writeRateLimiter,
  validate({ params: idParamSchema, body: adminStatusSchema }),
  setUserStatusAdmin
);

// Course oversight & content moderation
router.get("/courses", validate({ query: paginationQuerySchema }), listCoursesAdmin);
router.get("/reported-posts", validate({ query: paginationQuerySchema }), listReportedPostsAdmin);

// Instructor applications queue & atomic review
router.get(
  "/instructor-applications",
  validate({ query: listApplicationsQuerySchema }),
  listApplicationsAdmin
);
router.get("/instructor-applications/count", countPendingApplicationsAdmin);
router.get(
  "/instructor-applications/:id",
  validate({ params: idParamSchema }),
  getApplicationDetailAdmin
);
router.patch(
  "/instructor-applications/:id",
  writeRateLimiter,
  validate({ params: idParamSchema, body: reviewApplicationSchema }),
  reviewApplicationAdmin
);

export default router;
