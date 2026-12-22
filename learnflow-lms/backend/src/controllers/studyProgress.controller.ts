import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { studyProgressService } from "../services/studyProgress.service";

// Controller: returns the authenticated student's study streak and weekly goal progress.
export async function getMyStudyProgress(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await studyProgressService.getMyStudyProgress(req.supabase!, req.user!.id);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
