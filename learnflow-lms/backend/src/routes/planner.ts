import { Router } from "express";
import {
  attachMaterial,
  createAvailability,
  createPersonalMaterial,
  createSession,
  createStudyTask,
  deleteAvailability,
  deletePersonalMaterial,
  deleteSession,
  deleteStudyTask,
  detachMaterial,
  finishSession,
  getPreferences,
  getSessionDetail,
  listAvailability,
  listMySessions,
  listPersonalMaterials,
  listStudyMethods,
  listStudyTasks,
  markMissed,
  rescheduleSession,
  suggestMethods,
  updateStudyTask,
  upsertPreferences,
} from "../controllers/planner.controller";
import { requireActive, requireAuth } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema, paginationQuerySchema } from "../schemas/common";
import {
  attachMaterialSchema,
  createAvailabilitySchema,
  createPersonalMaterialSchema,
  createSessionSchema,
  createStudyTaskSchema,
  finishSessionSchema,
  listAvailabilityQuerySchema,
  listPersonalMaterialsQuerySchema,
  listSessionsQuerySchema,
  listTasksQuerySchema,
  rescheduleSessionSchema,
  suggestMethodSchema,
  updateStudyTaskSchema,
  upsertPreferencesSchema,
} from "../schemas/planner.schema";

const router = Router();

// Study method catalog & rule engine.
router.get(
  "/study-methods",
  requireAuth,
  requireActive,
  validate({ query: paginationQuerySchema }),
  listStudyMethods
);
router.post(
  "/suggest",
  requireAuth,
  requireActive,
  validate({ body: suggestMethodSchema }),
  suggestMethods
);

// Student study sessions & recovery workflow.
router.get(
  "/me/study-sessions",
  requireAuth,
  requireActive,
  validate({ query: listSessionsQuerySchema }),
  listMySessions
);
router.post(
  "/me/study-sessions",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ body: createSessionSchema }),
  createSession
);
router.get(
  "/study-sessions/:id",
  requireAuth,
  requireActive,
  validate({ params: idParamSchema }),
  getSessionDetail
);
router.post(
  "/study-sessions/:id/finish",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema, body: finishSessionSchema }),
  finishSession
);
router.post(
  "/study-sessions/:id/reschedule",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema, body: rescheduleSessionSchema }),
  rescheduleSession
);
router.post(
  "/study-sessions/:id/missed",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  markMissed
);
router.delete(
  "/study-sessions/:id",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteSession
);

// Session material attachments & personal uploads.
router.post(
  "/study-sessions/:id/materials",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema, body: attachMaterialSchema }),
  attachMaterial
);
router.delete(
  "/session-materials/:id",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  detachMaterial
);
router.get(
  "/me/personal-materials",
  requireAuth,
  requireActive,
  validate({ query: listPersonalMaterialsQuerySchema }),
  listPersonalMaterials
);
router.post(
  "/me/personal-materials",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ body: createPersonalMaterialSchema }),
  createPersonalMaterial
);

// Personal study tasks & planner preferences.
router.get(
  "/me/study-tasks",
  requireAuth,
  requireActive,
  validate({ query: listTasksQuerySchema }),
  listStudyTasks
);
router.post(
  "/me/study-tasks",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ body: createStudyTaskSchema }),
  createStudyTask
);
router.patch(
  "/study-tasks/:id",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateStudyTaskSchema }),
  updateStudyTask
);
router.delete(
  "/study-tasks/:id",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteStudyTask
);
router.get("/me/planner-preferences", requireAuth, requireActive, getPreferences);
router.put(
  "/me/planner-preferences",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ body: upsertPreferencesSchema }),
  upsertPreferences
);

router.delete(
  "/personal-materials/:id",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deletePersonalMaterial
);

// Weekly study availability windows.
router.get(
  "/me/study-availability",
  requireAuth,
  requireActive,
  validate({ query: listAvailabilityQuerySchema }),
  listAvailability
);
router.post(
  "/me/study-availability",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ body: createAvailabilitySchema }),
  createAvailability
);
router.delete(
  "/study-availability/:id",
  requireAuth,
  requireActive,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteAvailability
);

export default router;

