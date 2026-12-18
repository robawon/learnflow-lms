import { Router } from "express";
import { requireActive, requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema, paginationQuerySchema } from "../schemas/common";
import {
  createQuizQuestionSchema,
  createQuizSchema,
  listQuizzesQuerySchema,
  submitQuizAttemptSchema,
  updateQuizSchema,
} from "../schemas/quiz.schema";
import {
  addQuizQuestion,
  createCourseQuiz,
  deleteQuiz,
  deleteQuizQuestion,
  getQuizDetail,
  listCourseQuizzes,
  listQuizAttempts,
  startQuizAttempt,
  submitQuizAttempt,
  updateQuiz,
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

// Quiz questions management
router.post(
  "/quizzes/:id/questions",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: createQuizQuestionSchema }),
  addQuizQuestion
);
router.delete(
  "/quiz-questions/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  deleteQuizQuestion
);

// Quiz attempts & auto-grading
router.get(
  "/quizzes/:id/attempts",
  requireAuth,
  requireRole("instructor", "admin"),
  validate({ params: idParamSchema, query: paginationQuerySchema }),
  listQuizAttempts
);
router.post(
  "/quizzes/:id/attempts",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  startQuizAttempt
);
router.post(
  "/quiz-attempts/:id/submit",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: submitQuizAttemptSchema }),
  submitQuizAttempt
);

export default router;
