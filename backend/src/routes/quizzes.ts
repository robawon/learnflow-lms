import { Router } from "express";
import { requireActive, requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema, paginationQuerySchema } from "../schemas/common";
import {
  accommodationStudentParamSchema,
  createQuizQuestionSchema,
  createQuizSchema,
  listQuizzesQuerySchema,
  logIntegrityEventSchema,
  manualGradeAttemptSchema,
  saveQuizAnswerSchema,
  submitQuizAttemptSchema,
  updateQuizQuestionSchema,
  updateQuizSchema,
  upsertAccommodationSchema,
} from "../schemas/quiz.schema";
import {
  addQuizQuestion,
  createCourseQuiz,
  deleteQuiz,
  deleteQuizAccommodation,
  deleteQuizQuestion,
  exportQuizCsv,
  getQuizAnalysis,
  getQuizAttempt,
  getQuizDetail,
  getQuizMonitor,
  listCourseQuizzes,
  listQuizAccommodations,
  listQuizAttempts,
  logQuizIntegrityEvent,
  manualGradeQuizAttempt,
  regradeQuiz,
  saveQuizAnswer,
  startQuizAttempt,
  submitQuizAttempt,
  updateQuiz,
  updateQuizQuestion,
  upsertQuizAccommodation,
} from "../controllers/quiz.controller";

const router = Router();

// Course quizzes list & authoring
router.get(
  "/courses/:id/quizzes",
  requireAuth,
  requireActive,
  validate({ params: idParamSchema, query: listQuizzesQuerySchema }),
  listCourseQuizzes
);
router.post(
  "/courses/:id/quizzes",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: createQuizSchema }),
  createCourseQuiz
);

// Single quiz detail, update, delete
router.get("/quizzes/:id", requireAuth, requireActive, validate({ params: idParamSchema }), getQuizDetail);
router.patch(
  "/quizzes/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateQuizSchema }),
  updateQuiz
);
router.delete(
  "/quizzes/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteQuiz
);

// Quiz questions management (instructor/admin)
router.post(
  "/quizzes/:id/questions",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: createQuizQuestionSchema }),
  addQuizQuestion
);
router.patch(
  "/quiz-questions/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: updateQuizQuestionSchema }),
  updateQuizQuestion
);
router.delete(
  "/quiz-questions/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteQuizQuestion
);

// Staff & department head read-only reporting (attempts, monitor, analysis, CSV)
router.get(
  "/quizzes/:id/attempts",
  requireAuth,
  requireRole("instructor", "department_head", "admin"),
  validate({ params: idParamSchema, query: paginationQuerySchema }),
  listQuizAttempts
);
router.get(
  "/quizzes/:id/monitor",
  requireAuth,
  requireRole("instructor", "department_head", "admin"),
  validate({ params: idParamSchema }),
  getQuizMonitor
);
router.get(
  "/quizzes/:id/analysis",
  requireAuth,
  requireRole("instructor", "department_head", "admin"),
  validate({ params: idParamSchema }),
  getQuizAnalysis
);
router.get(
  "/quizzes/:id/export-csv",
  requireAuth,
  requireRole("instructor", "department_head", "admin"),
  validate({ params: idParamSchema }),
  exportQuizCsv
);

// Regrade & accommodations
router.post(
  "/quizzes/:id/regrade",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  regradeQuiz
);
router.get(
  "/quizzes/:id/accommodations",
  requireAuth,
  requireRole("instructor", "department_head", "admin"),
  validate({ params: idParamSchema }),
  listQuizAccommodations
);
router.put(
  "/quizzes/:id/accommodations",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: upsertAccommodationSchema }),
  upsertQuizAccommodation
);
router.delete(
  "/quizzes/:id/accommodations/:studentId",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: accommodationStudentParamSchema }),
  deleteQuizAccommodation
);

// Student attempt lifecycle (start/resume, fetch safe payload, autosave, integrity event, submit)
router.post(
  "/quizzes/:id/attempts",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  startQuizAttempt
);
router.get(
  "/quiz-attempts/:id",
  requireAuth,
  requireRole("student"),
  validate({ params: idParamSchema }),
  getQuizAttempt
);
router.post(
  "/quiz-attempts/:id/save",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: saveQuizAnswerSchema }),
  saveQuizAnswer
);
router.post(
  "/quiz-attempts/:id/events",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: logIntegrityEventSchema }),
  logQuizIntegrityEvent
);
router.post(
  "/quiz-attempts/:id/submit",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: submitQuizAttemptSchema }),
  submitQuizAttempt
);

// Manual grading / override (instructor/admin)
router.patch(
  "/quiz-attempts/:id/grade",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: manualGradeAttemptSchema }),
  manualGradeQuizAttempt
);

export default router;
