import { Router } from "express";
import { requireActive, requireAuth } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import {
  createDiscussionPostSchema,
  listDiscussionsQuerySchema,
  updateDiscussionPostSchema,
} from "../schemas/discussion.schema";
import {
  createCourseDiscussion,
  createGroupDiscussion,
  deleteDiscussionPost,
  listCourseDiscussions,
  listGroupDiscussions,
  reportDiscussionPost,
  updateDiscussionPost,
} from "../controllers/discussion.controller";

const router = Router();

// Course Q&A discussions
router.get(
  "/courses/:id/discussions",
  requireAuth,
  requireActive,
  validate({ params: idParamSchema, query: listDiscussionsQuerySchema }),
  listCourseDiscussions
);
router.post(
  "/courses/:id/discussions",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema, body: createDiscussionPostSchema }),
  createCourseDiscussion
);

// Study group discussions
router.get(
  "/study-groups/:id/discussions",
  requireAuth,
  requireActive,
  validate({ params: idParamSchema, query: listDiscussionsQuerySchema }),
  listGroupDiscussions
);
router.post(
  "/study-groups/:id/discussions",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema, body: createDiscussionPostSchema }),
  createGroupDiscussion
);

// Post editing, reporting, and moderation deletion
router.patch(
  "/discussions/:id",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateDiscussionPostSchema }),
  updateDiscussionPost
);
router.post(
  "/discussions/:id/report",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  reportDiscussionPost
);
router.delete(
  "/discussions/:id",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteDiscussionPost
);

export default router;
