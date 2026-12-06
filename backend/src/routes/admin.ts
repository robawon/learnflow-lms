import { Router, Response } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import { badRequest } from "../utils/errors";

const router = Router();

const roleSchema = z.object({
  role: z.enum(["student", "instructor", "admin"]),
});

const statusSchema = z.object({
  status: z.enum(["active", "suspended"]),
});

// Admin: lists all user profiles.
router.get("/users", requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Admin: updates a user's role.
router.patch("/users/:id/role", requireAuth, validate({ params: idParamSchema, body: roleSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("profiles")
      .update({ role: req.body.role })
      .eq("id", req.params.id)
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Admin: suspends or reactivates a user account.
router.patch("/users/:id/status", requireAuth, validate({ params: idParamSchema, body: statusSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("profiles")
      .update({ status: req.body.status })
      .eq("id", req.params.id)
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Admin: lists all courses across the platform.
router.get("/courses", requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("courses")
      .select("*, profiles(full_name, email)")
      .order("created_at", { ascending: false });

    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

export default router;
