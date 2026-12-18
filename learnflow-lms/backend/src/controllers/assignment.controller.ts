import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { assignmentService } from "../services/assignment.service";

// Controller: lists visible assignments for the current active user with pagination and search.
export async function listMyAssignments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q, courseId } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
      courseId?: string;
    };
    const result = await assignmentService.listMyAssignments(
      req.supabase!,
      req.user!.id,
      req.profile!.role,
      { page, pageSize, q, courseId }
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: returns the student's grades and lesson completion summary across enrolled courses.
export async function getMyGrades(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await assignmentService.getMyGrades(req.supabase!, req.user!.id);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: lists assignments for a course with submission counts (instructor/admin).
export async function listCourseAssignments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q } = req.query as unknown as { page: number; pageSize: number; q?: string };
    const result = await assignmentService.listCourseAssignments(req.supabase!, String(req.params.id), {
      page,
      pageSize,
      q,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: returns single assignment detail and student's own submissions if student.
export async function getAssignmentDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await assignmentService.getAssignmentDetail(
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

// Controller: creates an assignment for a course.
export async function createAssignment(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await assignmentService.createAssignment(req.supabase!, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates an existing assignment.
export async function updateAssignment(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await assignmentService.updateAssignment(req.supabase!, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes an assignment.
export async function deleteAssignment(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await assignmentService.deleteAssignment(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: submits student work (text answer and/or signed file path) for an assignment.
export async function submitAssignment(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await assignmentService.submitAssignment(
      req.supabase!,
      req.user!.id,
      String(req.params.id),
      req.body
    );
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: lists paginated submissions for an assignment (instructor/admin).
export async function listSubmissions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const result = await assignmentService.listSubmissions(req.supabase!, String(req.params.id), {
      page,
      pageSize,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: grades a student submission and validates score <= max_score.
export async function gradeSubmission(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await assignmentService.gradeSubmission(req.supabase!, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
