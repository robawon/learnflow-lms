import { Router } from "express";
import { requireActive, requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema, paginationQuerySchema } from "../schemas/common";
import {
  createAssignmentSchema,
  gradeSchema,
  listAssignmentsQuerySchema,
  submissionSchema,
  updateAssignmentSchema,
} from "../schemas/assignment.schema";
import {
  createAssignment,
  deleteAssignment,
  getAssignmentDetail,
  getMyGrades,
  gradeSubmission,
  listCourseAssignments,
  listMyAssignments,
  listSubmissions,
  submitAssignment,
  updateAssignment,
} from "../controllers/assignment.controller";

const router = Router();

// Student & active-user assignment overview and gradebook routes
router.get(
  "/me/assignments",
  requireAuth,
  requireActive,
  validate({ query: listAssignmentsQuerySchema }),
  listMyAssignments
);
router.get("/me/grades", requireAuth, requireRole("student"), getMyGrades);

// Course assignments & single assignment detail
router.get(
  "/courses/:id/assignments",
  requireAuth,
  requireRole("instructor", "admin"),
  validate({ params: idParamSchema, query: paginationQuerySchema }),
  listCourseAssignments
);
router.get("/assignments/:id", requireAuth, requireActive, validate({ params: idParamSchema }), getAssignmentDetail);

// Instructor assignment authoring
router.post(
  "/assignments",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ body: createAssignmentSchema }),
  createAssignment
);
router.patch(
  "/assignments/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateAssignmentSchema }),
  updateAssignment
);
router.delete(
  "/assignments/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteAssignment
);

// Student submissions & instructor grading
router.post(
  "/assignments/:id/submissions",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: submissionSchema }),
  submitAssignment
);
router.get(
  "/assignments/:id/submissions",
  requireAuth,
  requireRole("instructor", "admin"),
  validate({ params: idParamSchema, query: paginationQuerySchema }),
  listSubmissions
);
router.patch(
  "/submissions/:id/grade",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: gradeSchema }),
  gradeSubmission
);

export default router;
