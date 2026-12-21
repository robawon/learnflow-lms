import { Router } from "express";
import { requireActive, requireAuth } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import { createStudyGroupSchema, listStudyGroupsQuerySchema } from "../schemas/studyGroup.schema";
import {
  createStudyGroup,
  deleteStudyGroup,
  getStudyGroupDetail,
  joinStudyGroup,
  leaveStudyGroup,
  listStudyGroups,
} from "../controllers/studyGroup.controller";

const router = Router();

// Study groups directory, creation, detail, and membership
router.get(
  "/study-groups",
  requireAuth,
  requireActive,
  validate({ query: listStudyGroupsQuerySchema }),
  listStudyGroups
);
router.post(
  "/study-groups",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ body: createStudyGroupSchema }),
  createStudyGroup
);
router.get(
  "/study-groups/:id",
  requireAuth,
  requireActive,
  validate({ params: idParamSchema }),
  getStudyGroupDetail
);
router.delete(
  "/study-groups/:id",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteStudyGroup
);
router.post(
  "/study-groups/:id/join",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  joinStudyGroup
);
router.delete(
  "/study-groups/:id/leave",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  leaveStudyGroup
);

export default router;
