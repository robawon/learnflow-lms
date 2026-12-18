import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { announcementService } from "../services/announcement.service";

// Controller: lists announcements for a course with pagination.
export async function listCourseAnnouncements(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q } = req.query as unknown as { page: number; pageSize: number; q?: string };
    const result = await announcementService.listByCourse(req.supabase!, String(req.params.id), {
      page,
      pageSize,
      q,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: posts a new announcement to a course from the verified user token.
export async function createCourseAnnouncement(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await announcementService.create(
      req.supabase!,
      String(req.params.id),
      req.user!.id,
      req.body
    );
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates an existing announcement.
export async function updateAnnouncement(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await announcementService.update(req.supabase!, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes an announcement.
export async function deleteAnnouncement(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await announcementService.delete(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
