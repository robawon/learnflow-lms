import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { auditService } from "../services/audit.service";

// Admin: lists audit log entries with pagination and filtering.
export async function listAuditLogAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q, entityType, action } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
      entityType?: string;
      action?: string;
    };
    const result = await auditService.list(req.supabase!, { page, pageSize, q, entityType, action });
    res.json(result);
  } catch (err) {
    next(err);
  }
}
