import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import type { AccountStatus, UserRole } from "../types/models";
import { adminService } from "../services/admin.service";

// Controller (Admin): lists users with filtering, search, and pagination.
export async function listUsersAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q, role, status } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
      role?: UserRole | "all";
      status?: AccountStatus | "all";
    };
    const result = await adminService.listUsers(req.supabase!, { page, pageSize, q, role, status });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller (Admin): updates a user's role.
export async function setUserRoleAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await adminService.setUserRole(req.supabase!, req.user!.id, String(req.params.id), req.body.role);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller (Admin): suspends or activates a user account.
export async function setUserStatusAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await adminService.setUserStatus(req.supabase!, req.user!.id, String(req.params.id), req.body.status);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller (Admin): assigns a user to a department.
export async function setUserDepartmentAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await adminService.setUserDepartment(
      req.supabase!,
      req.user!.id,
      String(req.params.id),
      req.body.department_id
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller (Admin): lists all courses across the platform.
export async function listCoursesAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q } = req.query as unknown as { page: number; pageSize: number; q?: string };
    const result = await adminService.listCourses(req.supabase!, { page, pageSize, q });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller (Admin): lists reported discussion posts across the platform for moderation.
export async function listReportedPostsAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const result = await adminService.listReportedPosts(req.supabase!, { page, pageSize });
    res.json(result);
  } catch (err) {
    next(err);
  }
}
