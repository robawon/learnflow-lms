import { Router, Response } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import { badRequest, notFound } from "../utils/errors";

const router = Router();

const createSessionSchema = z.object({
  title: z.string().min(1).max(200),
  course_id: z.string().uuid().optional().nullable(),
  assignment_id: z.string().uuid().optional().nullable(),
  study_method_id: z.string().uuid().optional().nullable(),
  method_reason: z.string().optional().nullable(),
  planned_start: z.string().min(1),
  planned_minutes: z.coerce.number().int().min(5).max(600).default(45),
});

const finishSessionSchema = z.object({
  actual_minutes: z.coerce.number().int().min(0),
  outcome: z.enum(["completed", "partial"]).default("completed"),
  notes: z.string().optional().nullable(),
  rating: z.coerce.number().int().min(1).max(5).optional().nullable(),
});

const rescheduleSchema = z.object({
  planned_start: z.string().min(1),
});

const attachMaterialSchema = z.object({
  material_id: z.string().uuid().optional(),
  personal_material_id: z.string().uuid().optional(),
});

const suggestSchema = z.object({
  task_type: z.string().min(1),
  minutes: z.coerce.number().int().min(5).default(45),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
});

// Lists the current student's study sessions.
router.get("/me/study-sessions", requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("study_sessions")
      .select("*, courses(title), study_methods(name)")
      .eq("student_id", req.user!.id)
      .order("planned_start", { ascending: true });

    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Creates a new study session for the current student.
router.post("/me/study-sessions", requireAuth, validate({ body: createSessionSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("study_sessions")
      .insert({ ...req.body, student_id: req.user!.id, status: "planned" })
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// Returns a single study session with its attached materials.
router.get("/study-sessions/:id", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("study_sessions")
      .select("*, courses(title), study_methods(*), session_materials(*, materials(*), personal_materials(*))")
      .eq("id", req.params.id)
      .single();

    if (error || !data) throw notFound("Study session not found");
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Marks a study session as completed or partial with notes and optional rating.
router.post("/study-sessions/:id/finish", requireAuth, validate({ params: idParamSchema, body: finishSessionSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("study_sessions")
      .update({
        status: req.body.outcome,
        actual_minutes: req.body.actual_minutes,
        notes: req.body.notes ?? null,
        rating: req.body.rating ?? null,
      })
      .eq("id", req.params.id)
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Reschedules a missed or planned study session.
router.post("/study-sessions/:id/reschedule", requireAuth, validate({ params: idParamSchema, body: rescheduleSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("study_sessions")
      .update({
        planned_start: req.body.planned_start,
        status: "planned",
      })
      .eq("id", req.params.id)
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Marks a study session as missed.
router.post("/study-sessions/:id/missed", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("study_sessions")
      .update({ status: "missed" })
      .eq("id", req.params.id)
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Deletes a study session.
router.delete("/study-sessions/:id", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { error } = await req.supabase!.from("study_sessions").delete().eq("id", req.params.id);
    if (error) throw badRequest(error.message);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// Attaches a course or personal material to a study session.
router.post("/study-sessions/:id/materials", requireAuth, validate({ params: idParamSchema, body: attachMaterialSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("session_materials")
      .insert({
        session_id: req.params.id,
        material_id: req.body.material_id ?? null,
        personal_material_id: req.body.personal_material_id ?? null,
      })
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// Detaches a material from a study session.
router.delete("/session-materials/:id", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { error } = await req.supabase!.from("session_materials").delete().eq("id", req.params.id);
    if (error) throw badRequest(error.message);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// Lists all available study methods.
router.get("/study-methods", requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!.from("study_methods").select("*").order("name");
    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Suggests a study method based on task type, duration, and difficulty.
router.post("/suggest", requireAuth, validate({ body: suggestSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { task_type, minutes, difficulty } = req.body;
    const { data: methods, error } = await req.supabase!.from("study_methods").select("*");
    if (error) throw badRequest(error.message);

    const list = methods ?? [];
    let chosen = list[0] ?? null;
    let reason = "Balanced focus method for general study.";

    if (task_type === "memorization" || difficulty === "hard") {
      chosen = list.find((m) => m.name.toLowerCase().includes("spaced") || m.name.toLowerCase().includes("active")) ?? chosen;
      reason = "Active recall and spaced repetition maximize long-term retention for challenging material.";
    } else if (minutes <= 35) {
      chosen = list.find((m) => m.name.toLowerCase().includes("pomodoro")) ?? chosen;
      reason = "Short, timed Pomodoro blocks maintain high concentration.";
    } else if (task_type === "concept") {
      chosen = list.find((m) => m.name.toLowerCase().includes("feynman")) ?? chosen;
      reason = "The Feynman technique uncovers gaps by explaining concepts simply.";
    }

    res.json({ data: { method: chosen, reason } });
  } catch (err) {
    next(err);
  }
});

export default router;
