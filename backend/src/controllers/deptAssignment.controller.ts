import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { deptAssignmentService } from "../services/deptAssignment.service";

// Extracts a route param cleanly as a string under Express v5 typings.
function paramStr(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

// Returns the department head's scoped workspace (courses, instructors, students, KPIs).
export async function getDeptWorkspace(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const departmentId = typeof req.query.departmentId === "string" ? req.query.departmentId : undefined;
    const data = await deptAssignmentService.getWorkspace(req.supabase!, req.profile!, departmentId);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Creates a new course inside the caller's department and assigns its owner instructor.
export async function createDeptCourse(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await deptAssignmentService.createCourse(req.supabase!, req.profile!, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Assigns an owner or co-instructor to a course inside the department.
export async function assignCourseInstructor(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await deptAssignmentService.assignInstructor(
      req.supabase!,
      req.profile!,
      paramStr(req.params.courseId),
      req.body
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Removes a co-instructor from a course inside the department.
export async function removeCourseInstructor(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await deptAssignmentService.removeInstructor(
      req.supabase!,
      req.profile!,
      paramStr(req.params.courseId),
      paramStr(req.params.instructorId)
    );
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Bulk assigns students (individual, CSV codes/emails, year, or year+section) to a course.
export async function assignCourseStudents(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await deptAssignmentService.assignStudents(
      req.supabase!,
      req.profile!,
      paramStr(req.params.courseId),
      req.body
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Removes a student enrollment from a course inside the department.
export async function removeCourseStudent(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await deptAssignmentService.removeStudent(
      req.supabase!,
      req.profile!,
      paramStr(req.params.courseId),
      paramStr(req.params.studentId)
    );
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Returns read-only course roster & progress summary for department heads and admins.
export async function getDeptCourseProgress(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await deptAssignmentService.getCourseProgress(
      req.supabase!,
      req.profile!,
      paramStr(req.params.courseId)
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
