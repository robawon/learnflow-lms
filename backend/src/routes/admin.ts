import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema, paginationQuerySchema } from "../schemas/common";
import {
  adminDepartmentAssignSchema,
  adminRoleSchema,
  adminStatusSchema,
  createDepartmentSchema,
  listAuditLogQuerySchema,
  listUsersQuerySchema,
  updateDepartmentSchema,
} from "../schemas/admin.schema";
import {
  listAccountRequestsQuerySchema,
  provisionDirectAccountsSchema,
  rejectAccountRequestSchema,
} from "../schemas/accountRequest.schema";
import {
  listCoursesAdmin,
  listReportedPostsAdmin,
  listUsersAdmin,
  setUserDepartmentAdmin,
  setUserRoleAdmin,
  setUserStatusAdmin,
} from "../controllers/admin.controller";
import {
  createDepartmentAdmin,
  deleteDepartmentAdmin,
  listDepartments,
  updateDepartmentAdmin,
} from "../controllers/department.controller";
import { listAuditLogAdmin } from "../controllers/audit.controller";
import {
  getAccountRequestDetail,
  getProvisioningStatus,
  listAccountRequests,
  processAccountRequestAdmin,
  provisionDirectAccountsAdmin,
  rejectAccountRequestAdmin,
  resetUserPasswordAdmin,
} from "../controllers/accountRequest.controller";

const router = Router();

// All /admin routes require an active admin account.
router.use(requireAuth, requireRole("admin"));

// Provisioning capability check
router.get("/provisioning-status", getProvisioningStatus);

// User management & direct provisioning
router.get("/users", validate({ query: listUsersQuerySchema }), listUsersAdmin);
router.post(
  "/users/provision",
  writeRateLimiter,
  validate({ body: provisionDirectAccountsSchema }),
  provisionDirectAccountsAdmin
);
router.post(
  "/users/:id/reset-password",
  writeRateLimiter,
  validate({ params: idParamSchema }),
  resetUserPasswordAdmin
);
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
router.patch(
  "/users/:id/department",
  writeRateLimiter,
  validate({ params: idParamSchema, body: adminDepartmentAssignSchema }),
  setUserDepartmentAdmin
);

// Account requests queue
router.get(
  "/account-requests",
  validate({ query: listAccountRequestsQuerySchema }),
  listAccountRequests
);
router.get(
  "/account-requests/:id",
  validate({ params: idParamSchema }),
  getAccountRequestDetail
);
router.post(
  "/account-requests/:id/process",
  writeRateLimiter,
  validate({ params: idParamSchema }),
  processAccountRequestAdmin
);
router.post(
  "/account-requests/:id/reject",
  writeRateLimiter,
  validate({ params: idParamSchema, body: rejectAccountRequestSchema }),
  rejectAccountRequestAdmin
);

// Departments management
router.get("/departments", validate({ query: paginationQuerySchema }), listDepartments);
router.post(
  "/departments",
  writeRateLimiter,
  validate({ body: createDepartmentSchema }),
  createDepartmentAdmin
);
router.patch(
  "/departments/:id",
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateDepartmentSchema }),
  updateDepartmentAdmin
);
router.delete(
  "/departments/:id",
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteDepartmentAdmin
);

// Audit log (read-only)
router.get("/audit-log", validate({ query: listAuditLogQuerySchema }), listAuditLogAdmin);

// Course oversight & content moderation
router.get("/courses", validate({ query: paginationQuerySchema }), listCoursesAdmin);
router.get("/reported-posts", validate({ query: paginationQuerySchema }), listReportedPostsAdmin);

export default router;
