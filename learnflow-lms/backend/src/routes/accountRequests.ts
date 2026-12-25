import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import {
  createAccountRequestSchema,
  listAccountRequestsQuerySchema,
} from "../schemas/accountRequest.schema";
import {
  createAccountRequest,
  getAccountRequestDetail,
  listAccountRequests,
} from "../controllers/accountRequest.controller";

const router = Router();

// Department head (and admin) account request endpoints.
router.get(
  "/department-head/account-requests",
  requireAuth,
  requireRole("department_head", "admin"),
  validate({ query: listAccountRequestsQuerySchema }),
  listAccountRequests
);

router.post(
  "/department-head/account-requests",
  requireAuth,
  requireRole("department_head", "admin"),
  writeRateLimiter,
  validate({ body: createAccountRequestSchema }),
  createAccountRequest
);

router.get(
  "/department-head/account-requests/:id",
  requireAuth,
  requireRole("department_head", "admin"),
  validate({ params: idParamSchema }),
  getAccountRequestDetail
);

export default router;
