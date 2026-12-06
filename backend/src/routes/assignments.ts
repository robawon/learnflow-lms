import { Router, Response } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import { badRequest } from "../utils/errors";

const router = Router();

const createAssignmentSchema = z.object({
  course_id: z.string().uuid(),
  title: z.string().min(1).max(200),
  instructions: z.string().optional().nullable(),
  due_at: z.string().min(1),
  max_score: z.coerce.number().int().min(1).default(100),
  allow_resubmit: z.boolean().default(false),
});

const submissionSchema = z.object({
  text_answer: z.string().optional().nullable(),
  file_path: z.string().optional().nullable(),
});

const gradeSchema = z.object({
  score: z.coerce.number().min(0),
  feedback: z.string().optional().nullable(),
});

// Lists assignments for the current student's enrolled courses.
router.get("/me/assignments", requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("assignments")
      .select("*, courses(title)")
      .order("due_at", { ascending: true });

    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Instructor: creates a new assignment.
router.post("/assignments", requireAuth, validate({ body: createAssignmentSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("assignments")
      .insert(req.body)
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// Instructor: deletes an assignment.
router.delete("/assignments/:id", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { error } = await req.supabase!.from("assignments").delete().eq("id", req.params.id);
    if (error) throw badRequest(error.message);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// Student: submits an assignment.
router.post("/assignments/:id/submissions", requireAuth, validate({ params: idParamSchema, body: submissionSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("submissions")
      .insert({
        assignment_id: req.params.id,
        student_id: req.user!.id,
        text_answer: req.body.text_answer ?? null,
        file_path: req.body.file_path ?? null,
      })
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// Instructor: lists submissions for an assignment.
router.get("/assignments/:id/submissions", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("submissions")
      .select("*, profiles(id, full_name, email)")
      .eq("assignment_id", req.params.id)
      .order("submitted_at", { ascending: false });

    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Instructor: grades a submission.
router.patch("/submissions/:id/grade", requireAuth, validate({ params: idParamSchema, body: gradeSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("submissions")
      .update({
        score: req.body.score,
        feedback: req.body.feedback ?? null,
        graded_at: new Date().toISOString(),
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

export default router;
