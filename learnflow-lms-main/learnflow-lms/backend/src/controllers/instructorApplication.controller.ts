import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { instructorApplicationService } from "../services/instructorApplication.service";

// Controller: returns the current applicant's instructor application and review history.
export async function getMyApplication(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await instructorApplicationService.getMyApplication(req.supabase!, req.user!.id);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: attaches a CV PDF path to the current user's pending application.
export async function attachApplicationCv(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await instructorApplicationService.attachPendingCv(
      req.supabase!,
      req.user!.id,
      req.body.cv_path
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: submits a new instructor application for a rejected applicant.
export async function reapplyInstructor(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await instructorApplicationService.reapply(req.supabase!, req.user!.id, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller (Admin): lists instructor applications with filtering, search, and pagination.
export async function listApplicationsAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, status, q } = req.query as unknown as {
      page: number;
      pageSize: number;
      status?: string;
      q?: string;
    };
    const result = await instructorApplicationService.listForAdmin(req.supabase!, { page, pageSize, status, q });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller (Admin): returns pending instructor application count for sidebar badge.
export async function countPendingApplicationsAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await instructorApplicationService.getPendingCount(req.supabase!);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller (Admin): gets full detail of one instructor application including signed CV URL.
export async function getApplicationDetailAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await instructorApplicationService.getDetailForAdmin(req.supabase!, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller (Admin): approves or rejects an instructor application atomically.
export async function reviewApplicationAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await instructorApplicationService.review(
      req.supabase!,
      String(req.params.id),
      req.body.decision,
      req.body.note
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
