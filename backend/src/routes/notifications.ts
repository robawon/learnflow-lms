import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import { listNotificationsQuerySchema } from "../schemas/notification.schema";
import {
  getMyUnreadNotificationCount,
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../controllers/notification.controller";

const router = Router();

// Authenticated notification inbox endpoints
router.get(
  "/me/notifications",
  requireAuth,
  validate({ query: listNotificationsQuerySchema }),
  listMyNotifications
);
router.get("/me/notifications/count", requireAuth, getMyUnreadNotificationCount);
router.patch(
  "/me/notifications/:id/read",
  requireAuth,
  writeRateLimiter,
  validate({ params: idParamSchema }),
  markNotificationRead
);
router.post("/me/notifications/read-all", requireAuth, writeRateLimiter, markAllNotificationsRead);

export default router;
