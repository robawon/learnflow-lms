import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { quizService } from "../services/quiz.service";

// Controller: lists quizzes for a course with student attempt status or question count.
export async function listCourseQuizzes(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q } = req.query as unknown as { page: number; pageSize: number; q?: string };
    const result = await quizService.listByCourse(
      req.supabase!,
      String(req.params.id),
      req.user!.id,
      req.profile!.role,
      { page, pageSize, q }
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: returns quiz detail, questions, and student's own attempts.
export async function getQuizDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.getQuizDetail(
      req.supabase!,
      String(req.params.id),
      req.user!.id,
      req.profile!.role
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: creates a new quiz in a course.
export async function createCourseQuiz(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.createQuiz(req.supabase!, String(req.params.id), req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates quiz settings.
export async function updateQuiz(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.updateQuiz(req.supabase!, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a quiz.
export async function deleteQuiz(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await quizService.deleteQuiz(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: adds a question and its options to a quiz.
export async function addQuizQuestion(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.addQuestion(req.supabase!, String(req.params.id), req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a question from a quiz.
export async function deleteQuizQuestion(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await quizService.deleteQuestion(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: starts or resumes a quiz attempt for an enrolled student.
export async function startQuizAttempt(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.startAttempt(req.supabase!, String(req.params.id));
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: submits student answers for grading.
export async function submitQuizAttempt(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.submitAttempt(
      req.supabase!,
      String(req.params.id),
      req.body.answers
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: lists paginated attempts for a quiz (instructor/admin).
export async function listQuizAttempts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const result = await quizService.listAttempts(req.supabase!, String(req.params.id), {
      page,
      pageSize,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}
