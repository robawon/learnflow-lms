import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { quizService } from "../services/quiz.service";

// Normalizes Express v5 req.params values to a single string.
function paramStr(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

// Lists quizzes for a course with student attempt status or question count.
export async function listCourseQuizzes(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q } = req.query as unknown as { page: number; pageSize: number; q?: string };
    const result = await quizService.listByCourse(
      req.supabase!,
      paramStr(req.params.id),
      req.user!.id,
      req.profile!.role,
      { page, pageSize, q }
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Returns quiz metadata for students (no questions/answer keys!) or full authoring detail for staff/dept head.
export async function getQuizDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.getQuizDetail(
      req.supabase!,
      paramStr(req.params.id),
      req.user!.id,
      req.profile!.role
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Creates a new quiz in a course.
export async function createCourseQuiz(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.createQuiz(req.supabase!, paramStr(req.params.id), req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Updates quiz settings (or releases manual-mode results).
export async function updateQuiz(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.updateQuiz(req.supabase!, paramStr(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Deletes a quiz.
export async function deleteQuiz(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await quizService.deleteQuiz(req.supabase!, paramStr(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Adds a question (any of the 7 supported types) to a quiz.
export async function addQuizQuestion(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.addQuestion(req.supabase!, paramStr(req.params.id), req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Updates an existing quiz question.
export async function updateQuizQuestion(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.updateQuestion(req.supabase!, paramStr(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Deletes a question from a quiz.
export async function deleteQuizQuestion(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await quizService.deleteQuestion(req.supabase!, paramStr(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Starts or resumes a quiz attempt for an enrolled student and returns safe question payload.
export async function startQuizAttempt(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.startAttempt(req.supabase!, paramStr(req.params.id));
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Returns safe attempt payload for the owning student.
export async function getQuizAttempt(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.getAttemptPayload(req.supabase!, paramStr(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Autosaves a single student answer while attempt is in progress.
export async function saveQuizAnswer(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.saveAnswer(req.supabase!, paramStr(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Submits student answers for server-authoritative grading.
export async function submitQuizAttempt(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.submitAttempt(
      req.supabase!,
      paramStr(req.params.id),
      req.body.answers
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Logs an integrity event during an active attempt.
export async function logQuizIntegrityEvent(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.logIntegrityEvent(
      req.supabase!,
      paramStr(req.params.id),
      req.body.event_type,
      req.body.metadata ?? {}
    );
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Lists paginated attempts for a quiz (staff & dept head).
export async function listQuizAttempts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const result = await quizService.listAttempts(req.supabase!, paramStr(req.params.id), {
      page,
      pageSize,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Live exam monitor snapshot (staff & dept head).
export async function getQuizMonitor(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.getMonitorSnapshot(req.supabase!, paramStr(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Item analysis snapshot (staff & dept head).
export async function getQuizAnalysis(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.getItemAnalysis(req.supabase!, paramStr(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Formula-injection-safe CSV export (staff & dept head).
export async function exportQuizCsv(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { filename, csv } = await quizService.exportCsv(req.supabase!, paramStr(req.params.id));
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

// Manually grades or overrides answers on an attempt (instructor/admin).
export async function manualGradeQuizAttempt(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.manualGradeAttempt(
      req.supabase!,
      paramStr(req.params.id),
      req.body.grades
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Regrades auto-gradable answers on finished attempts (instructor/admin).
export async function regradeQuiz(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.regradeQuiz(req.supabase!, paramStr(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Lists accommodations + course student roster for a quiz (staff & dept head).
export async function listQuizAccommodations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.listAccommodations(req.supabase!, paramStr(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Upserts a student accommodation for a quiz (instructor/admin).
export async function upsertQuizAccommodation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await quizService.upsertAccommodation(
      req.supabase!,
      paramStr(req.params.id),
      req.user!.id,
      req.body
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Deletes a student accommodation for a quiz (instructor/admin).
export async function deleteQuizAccommodation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await quizService.deleteAccommodation(
      req.supabase!,
      paramStr(req.params.id),
      paramStr(req.params.studentId)
    );
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
