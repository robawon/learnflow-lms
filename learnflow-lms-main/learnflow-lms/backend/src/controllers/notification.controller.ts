import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { notificationService } from "../services/notification.service";

// Controller: lists the authenticated user's notifications with unread filter and pagination.
export async function listMyNotifications(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, unreadOnly } = req.query as unknown as {
      page: number;
      pageSize: number;
      unreadOnly?: boolean;
    };
    const result = await notificationService.listMine(req.supabase!, req.user!.id, {
      page,
      pageSize,
      unreadOnly,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: returns unread notification count for the current user.
export async function getMyUnreadNotificationCount(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await notificationService.getUnreadCount(req.supabase!, req.user!.id);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: marks one notification as read for the authenticated user.
export async function markNotificationRead(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await notificationService.markRead(req.supabase!, req.user!.id, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: marks all unread notifications as read for the authenticated user.
export async function markAllNotificationsRead(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await notificationService.markAllRead(req.supabase!, req.user!.id);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
