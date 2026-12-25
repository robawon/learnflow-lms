import { Router } from "express";
import { requireActive, requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { paginationQuerySchema } from "../schemas/common";
import { listDepartments } from "../controllers/department.controller";
import {
  assignCourseInstructor,
  assignCourseStudents,
  createDeptCourse,
  getDeptCourseProgress,
  getDeptWorkspace,
  removeCourseInstructor,
  removeCourseStudent,
} from "../controllers/deptAssignment.controller";
import {
  assignInstructorSchema,
  assignStudentsSchema,
  courseIdParamSchema,
  courseInstructorParamsSchema,
  courseStudentParamsSchema,
  createDeptCourseSchema,
  workspaceQuerySchema,
} from "../schemas/deptAssignment.schema";

const router = Router();

// Authenticated users may list departments (for filters and assignment UIs).
router.get("/", requireAuth, requireActive, validate({ query: paginationQuerySchema }), listDepartments);

// Department Head / Admin scoped workspace and course assignment routes.
router.get(
  "/workspace",
  requireAuth,
  requireRole("department_head", "admin"),
  validate({ query: workspaceQuerySchema }),
  getDeptWorkspace
);

router.post(
  "/courses",
  requireAuth,
  requireRole("department_head", "admin"),
  writeRateLimiter,
  validate({ body: createDeptCourseSchema }),
  createDeptCourse
);

router.put(
  "/courses/:courseId/instructors",
  requireAuth,
  requireRole("department_head", "admin"),
  writeRateLimiter,
  validate({ params: courseIdParamSchema, body: assignInstructorSchema }),
  assignCourseInstructor
);

router.delete(
  "/courses/:courseId/instructors/:instructorId",
  requireAuth,
  requireRole("department_head", "admin"),
  writeRateLimiter,
  validate({ params: courseInstructorParamsSchema }),
  removeCourseInstructor
);

router.post(
  "/courses/:courseId/students",
  requireAuth,
  requireRole("department_head", "admin"),
  writeRateLimiter,
  validate({ params: courseIdParamSchema, body: assignStudentsSchema }),
  assignCourseStudents
);

router.delete(
  "/courses/:courseId/students/:studentId",
  requireAuth,
  requireRole("department_head", "admin"),
  writeRateLimiter,
  validate({ params: courseStudentParamsSchema }),
  removeCourseStudent
);

router.get(
  "/courses/:courseId/progress",
  requireAuth,
  requireRole("department_head", "admin"),
  validate({ params: courseIdParamSchema }),
  getDeptCourseProgress
);

export default router;
