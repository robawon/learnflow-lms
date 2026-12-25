import { Router, Response } from "express";
import { AuthenticatedRequest, requireActive, requireAuth, requireRole } from "../middleware/auth";
import { forbidden } from "../utils/errors";

const router = Router();

// Student live dashboard summary via Postgres RPC.
router.get("/student", requireAuth, requireRole("student"), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!.rpc("get_student_dashboard");
    if (error) throw forbidden(error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Instructor live dashboard summary via Postgres RPC.
router.get("/instructor", requireAuth, requireRole("instructor"), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!.rpc("get_instructor_dashboard");
    if (error) throw forbidden(error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Department head live dashboard summary via Postgres RPC.
router.get(
  "/department-head",
  requireAuth,
  requireRole("department_head", "admin"),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const departmentId =
        typeof req.query.departmentId === "string" ? req.query.departmentId : null;
      const { data, error } = await req.supabase!.rpc("get_department_head_dashboard", {
        p_department_id: departmentId,
      });
      if (error) throw forbidden(error.message);
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

// Admin live dashboard summary via Postgres RPC.
router.get("/admin", requireAuth, requireRole("admin"), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!.rpc("get_admin_dashboard");
    if (error) throw forbidden(error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Keep requireActive referenced for clarity if expanded later.
void requireActive;

export default router;
