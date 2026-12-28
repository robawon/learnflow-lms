import { Router } from "express";
import { optionalAuth, requireActive, requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema, paginationQuerySchema } from "../schemas/common";
import {
  courseStatusSchema,
  createCourseSchema,
  createMaterialSchema,
  gradebookExportQuerySchema,
  lessonSchema,
  listCoursesQuerySchema,
  moduleSchema,
  updateCourseSchema,
  updateLessonSchema,
  updateModuleSchema,
} from "../schemas/course.schema";
import {
  addLesson,
  addModule,
  createCourse,
  createMaterial,
  deleteCourse,
  deleteLesson,
  deleteMaterial,
  deleteModule,
  exportCourseGradebookCsv,
  getCourseDetail,
  getCourseGradebook,
  listMaterials,
  listMyInstructorCourses,
  listPublishedCourses,
  updateCourse,
  updateCourseStatus,
  updateLesson,
  updateModule,
} from "../controllers/course.controller";

const router = Router();

// Public catalog and course detail routes
router.get("/", optionalAuth, validate({ query: listCoursesQuerySchema }), listPublishedCourses);
router.get(
  "/mine",
  requireAuth,
  requireRole("instructor", "admin"),
  validate({ query: paginationQuerySchema }),
  listMyInstructorCourses
);
router.get("/:id", optionalAuth, validate({ params: idParamSchema }), getCourseDetail);

// Instructor / Admin course authoring routes (requireActive + requireRole)
router.post(
  "/",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ body: createCourseSchema }),
  createCourse
);
router.patch(
  "/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateCourseSchema }),
  updateCourse
);
router.patch(
  "/:id/status",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: courseStatusSchema }),
  updateCourseStatus
);
router.delete(
  "/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteCourse
);

// Modules and lessons
router.post(
  "/:id/modules",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: moduleSchema }),
  addModule
);
router.patch(
  "/modules/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateModuleSchema }),
  updateModule
);
router.delete(
  "/modules/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteModule
);
router.post(
  "/modules/:id/lessons",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: lessonSchema }),
  addLesson
);
router.patch(
  "/lessons/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateLessonSchema }),
  updateLesson
);
router.delete(
  "/lessons/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteLesson
);

// Course gradebook (read-only for department head of course)
router.get(
  "/:id/gradebook",
  requireAuth,
  requireRole("instructor", "department_head", "admin"),
  validate({ params: idParamSchema }),
  getCourseGradebook
);
router.get(
  "/:id/gradebook/export-csv",
  requireAuth,
  requireRole("instructor", "department_head", "admin"),
  validate({ params: idParamSchema, query: gradebookExportQuerySchema }),
  exportCourseGradebookCsv
);

// Course materials
router.get(
  "/:id/materials",
  requireAuth,
  requireActive,
  validate({ params: idParamSchema }),
  listMaterials
);
router.post(
  "/:id/materials",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: createMaterialSchema }),
  createMaterial
);
router.delete(
  "/materials/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteMaterial
);

export default router;
