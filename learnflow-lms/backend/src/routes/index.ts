import { Router } from "express";
import meRoutes from "./me";
import coursesRoutes from "./courses";
import enrollmentsRoutes from "./enrollments";
import assignmentsRoutes from "./assignments";
import plannerRoutes from "./planner";
import adminRoutes from "./admin";
import filesRoutes from "./files";
import dashboardRoutes from "./dashboard";
import announcementsRoutes from "./announcements";
import notificationsRoutes from "./notifications";
import quizzesRoutes from "./quizzes";
import discussionsRoutes from "./discussions";
import studyGroupsRoutes from "./studyGroups";
import certificatesRoutes from "./certificates";
import accountSwitcherRoutes from "./accountSwitcher";

const router = Router();

// Health check endpoint for uptime monitoring.
router.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Mount module routes under /api/v1.
router.use("/me", meRoutes);
router.use("/account-switcher", accountSwitcherRoutes);
router.use("/courses", coursesRoutes);
router.use("/", enrollmentsRoutes);
router.use("/", assignmentsRoutes);
router.use("/", announcementsRoutes);
router.use("/", notificationsRoutes);
router.use("/", quizzesRoutes);
router.use("/", discussionsRoutes);
router.use("/", studyGroupsRoutes);
router.use("/", certificatesRoutes);
router.use("/", plannerRoutes);
router.use("/admin", adminRoutes);
router.use("/files", filesRoutes);
router.use("/dashboard", dashboardRoutes);

export default router;
