import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { enrollmentService } from "../services/enrollment.service";

// Controller: enrolls the authenticated student in a course.
export async function enrollInCourse(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await enrollmentService.enrollStudent(req.supabase!, req.user!.id, String(req.params.id));
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: withdraws the authenticated student from a course.
export async function withdrawFromCourse(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await enrollmentService.withdrawStudent(req.supabase!, req.user!.id, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: lists the authenticated student's enrollments.
export async function listMyEnrollments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, status } = req.query as unknown as {
      page: number;
      pageSize: number;
      status?: string;
    };
    const result = await enrollmentService.listMyEnrollments(req.supabase!, req.user!.id, {
      page,
      pageSize,
      status,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: lists enrollments for an instructor's course.
export async function listCourseEnrollments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, status } = req.query as unknown as {
      page: number;
      pageSize: number;
      status?: string;
    };
    const result = await enrollmentService.listCourseEnrollments(req.supabase!, String(req.params.id), {
      page,
      pageSize,
      status,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: updates an enrollment status (approve/pending).
export async function updateEnrollmentStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await enrollmentService.updateEnrollmentStatus(
      req.supabase!,
      String(req.params.id),
      req.body.status
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes an enrollment.
export async function removeEnrollment(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await enrollmentService.removeEnrollment(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: marks a lesson complete.
export async function markLessonComplete(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await enrollmentService.markLessonComplete(req.supabase!, req.user!.id, String(req.params.id));
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: unmarks a lesson complete.
export async function unmarkLessonComplete(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await enrollmentService.unmarkLessonComplete(req.supabase!, req.user!.id, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
