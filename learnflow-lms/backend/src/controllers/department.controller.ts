import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { departmentService } from "../services/department.service";

// Lists departments (readable by signed-in users).
export async function listDepartments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q } = req.query as unknown as { page: number; pageSize: number; q?: string };
    const result = await departmentService.list(req.supabase!, { page, pageSize, q });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Admin: creates a new department.
export async function createDepartmentAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await departmentService.create(req.supabase!, req.user!.id, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Admin: updates a department.
export async function updateDepartmentAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await departmentService.update(req.supabase!, req.user!.id, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Admin: deletes a department.
export async function deleteDepartmentAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await departmentService.remove(req.supabase!, req.user!.id, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
