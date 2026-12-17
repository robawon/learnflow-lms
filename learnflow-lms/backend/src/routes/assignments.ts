import { Router, Response } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireActive, requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema, paginationQuerySchema } from "../schemas/common";
import { badRequest, mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta, getPaginationRange } from "../utils/pagination";

const router = Router();

const createAssignmentSchema = z.object({
  course_id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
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

// Lists assignments for the current active user (RLS filters by enrollment/ownership).
router.get(
  "/me/assignments",
  requireAuth,
  requireActive,
  validate({ query: paginationQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { page, pageSize, q } = req.query as unknown as { page: number; pageSize: number; q?: string };
      const { from, to } = getPaginationRange(page, pageSize);
      let query = req.supabase!
        .from("assignments")
        .select("*, courses(title)", { count: "exact" })
        .order("due_at", { ascending: true })
        .range(from, to);

      if (q) query = query.ilike("title", `%${q}%`);

      const { data, count, error } = await query;
      if (error) throw mapSupabaseError(error);
      const items = data ?? [];
      res.json({ data: items, meta: buildPaginationMeta(page, pageSize, count ?? items.length) });
    } catch (err) {
      next(err);
    }
  }
);

// Instructor: creates a new assignment.
router.post(
  "/assignments",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ body: createAssignmentSchema }),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { course_id, title, instructions, due_at, max_score, allow_resubmit } = req.body;
      const { data, error } = await req.supabase!
        .from("assignments")
        .insert({ course_id, title, instructions: instructions ?? null, due_at, max_score, allow_resubmit })
        .select()
        .single();

      if (error) throw mapSupabaseError(error);
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

// Instructor: deletes an assignment.
router.delete(
  "/assignments/:id",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { error } = await req.supabase!.from("assignments").delete().eq("id", req.params.id);
      if (error) throw mapSupabaseError(error);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }
);

// Student: submits an assignment.
router.post(
  "/assignments/:id/submissions",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: submissionSchema }),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      if (!req.body.text_answer && !req.body.file_path) {
        throw badRequest("Provide a text answer or attach a file");
      }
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

      if (error) throw mapSupabaseError(error);
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  }
);

// Instructor: lists submissions for an assignment.
router.get(
  "/assignments/:id/submissions",
  requireAuth,
  requireRole("instructor", "admin"),
  validate({ params: idParamSchema, query: paginationQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
      const { from, to } = getPaginationRange(page, pageSize);
      const { data, count, error } = await req.supabase!
        .from("submissions")
        .select("*, profiles(id, full_name, email)", { count: "exact" })
        .eq("assignment_id", req.params.id)
        .order("submitted_at", { ascending: false })
        .range(from, to);

      if (error) throw mapSupabaseError(error);
      const items = data ?? [];
      res.json({ data: items, meta: buildPaginationMeta(page, pageSize, count ?? items.length) });
    } catch (err) {
      next(err);
    }
  }
);

// Instructor: grades a submission with max_score validation.
router.patch(
  "/submissions/:id/grade",
  requireAuth,
  requireRole("instructor", "admin"),
  writeRateLimiter,
  validate({ params: idParamSchema, body: gradeSchema }),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { data: submission, error: subErr } = await req.supabase!
        .from("submissions")
        .select("id, assignments(max_score)")
        .eq("id", req.params.id)
        .single();
      if (subErr || !submission) throw notFound("Submission not found");

      const maxScore =
        (submission.assignments as unknown as { max_score?: number | null } | null)?.max_score ?? 100;
      if (req.body.score > maxScore) {
        throw badRequest(`Score cannot exceed assignment maximum (${maxScore})`);
      }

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

      if (error) throw mapSupabaseError(error);
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
