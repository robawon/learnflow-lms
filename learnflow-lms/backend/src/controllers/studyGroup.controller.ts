import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { studyGroupService } from "../services/studyGroup.service";

// Controller: lists study groups visible to the active user with filtering and pagination.
export async function listStudyGroups(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q, courseId, mineOnly } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
      courseId?: string;
      mineOnly?: boolean;
    };
    const result = await studyGroupService.list(req.supabase!, req.user!.id, {
      page,
      pageSize,
      q,
      courseId,
      mineOnly,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: returns details, members, and posts of a study group.
export async function getStudyGroupDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await studyGroupService.getDetail(req.supabase!, String(req.params.id), req.user!.id);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: creates a new peer study group owned by the verified token user.
export async function createStudyGroup(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await studyGroupService.create(req.supabase!, req.user!.id, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a study group (owner or admin).
export async function deleteStudyGroup(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await studyGroupService.deleteGroup(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: joins the current user to a study group.
export async function joinStudyGroup(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await studyGroupService.join(req.supabase!, String(req.params.id), req.user!.id);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: removes the current user from a study group.
export async function leaveStudyGroup(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await studyGroupService.leave(req.supabase!, String(req.params.id), req.user!.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
