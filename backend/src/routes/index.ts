import { Router, Response } from "express";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { notFound } from "../utils/errors";
import coursesRoutes from "./courses";
import enrollmentsRoutes from "./enrollments";
import assignmentsRoutes from "./assignments";
import plannerRoutes from "./planner";
import adminRoutes from "./admin";
import filesRoutes from "./files";
import dashboardRoutes from "./dashboard";

const router = Router();

// Health check endpoint for uptime monitoring.
router.get("/health", (_req, res: Response) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Returns the authenticated user's profile from Supabase (enforced by RLS).
router.get("/me", requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data: profile, error } = await req.supabase!
      .from("profiles")
      .select("id, full_name, email, role, status, created_at")
      .eq("id", req.user!.id)
      .single();

    if (error || !profile) {
      throw notFound("User profile not found");
    }

    res.json({ data: profile });
  } catch (err) {
    next(err);
  }
});

// Mount module routes under /api/v1.
router.use("/courses", coursesRoutes);
router.use("/", enrollmentsRoutes);
router.use("/", assignmentsRoutes);
router.use("/", plannerRoutes);
router.use("/admin", adminRoutes);
router.use("/files", filesRoutes);
router.use("/dashboard", dashboardRoutes);

export default router;
