import { Router, Response } from "express";
import { z } from "zod";
import { AuthenticatedRequest, optionalAuth, requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import { badRequest, forbidden, notFound } from "../utils/errors";

const router = Router();

const createCourseSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  kind: z.string().optional().default("theory"),
  objectives: z.string().optional().nullable(),
  prerequisites: z.string().optional().nullable(),
  enrollment: z.enum(["open", "approval", "restricted"]).default("open"),
  min_quiz_score: z.coerce.number().int().min(0).max(100).optional().default(50),
});

const updateCourseSchema = createCourseSchema.partial();

const statusSchema = z.object({
  status: z.enum(["draft", "published", "archived"]),
});

const moduleSchema = z.object({
  title: z.string().min(1).max(200),
  position: z.coerce.number().int().min(0).default(0),
});

const lessonSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().optional().nullable(),
  position: z.coerce.number().int().min(0).default(0),
});

// Lists published courses (or filters by ?q=).
router.get("/", optionalAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    let query = req.supabase!
      .from("courses")
      .select("id, title, description, category, status, enrollment, created_at")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (q) {
      query = query.ilike("title", `%${q}%`);
    }

    const { data, error } = await query;
    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Returns a single course with its modules, lessons, and materials.
router.get("/:id", optionalAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("courses")
      .select("*, course_modules(*, lessons(*)), materials(*)")
      .eq("id", req.params.id)
      .single();

    if (error || !data) throw notFound("Course not found");
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Creates a new course owned by the authenticated instructor.
router.post("/", requireAuth, validate({ body: createCourseSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("courses")
      .insert({ ...req.body, instructor_id: req.user!.id, status: "draft" })
      .select()
      .single();

    if (error) {
      console.error("[courses.create]", { userId: req.user!.id, code: error.code, message: error.message });
      if (error.code === "42501") throw forbidden("Only instructors or admins can create courses");
      throw badRequest(error.message);
    }
    console.log("[courses.create] ok", { userId: req.user!.id, courseId: data.id });
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// Updates course details.
router.patch("/:id", requireAuth, validate({ params: idParamSchema, body: updateCourseSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("courses")
      .update(req.body)
      .eq("id", req.params.id)
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Updates course publication status (draft, published, archived).
router.patch("/:id/status", requireAuth, validate({ params: idParamSchema, body: statusSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("courses")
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

// Creates a module inside a course.
router.post("/:id/modules", requireAuth, validate({ params: idParamSchema, body: moduleSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("course_modules")
      .insert({ course_id: req.params.id, ...req.body })
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// Deletes a module.
router.delete("/modules/:id", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { error } = await req.supabase!.from("course_modules").delete().eq("id", req.params.id);
    if (error) throw badRequest(error.message);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// Creates a lesson inside a module.
router.post("/modules/:id/lessons", requireAuth, validate({ params: idParamSchema, body: lessonSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("lessons")
      .insert({ module_id: req.params.id, ...req.body })
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// Deletes a lesson.
router.delete("/lessons/:id", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { error } = await req.supabase!.from("lessons").delete().eq("id", req.params.id);
    if (error) throw badRequest(error.message);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// Lists materials for a course.
router.get("/:id/materials", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("materials")
      .select("*")
      .eq("course_id", req.params.id)
      .order("created_at", { ascending: false });

    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Deletes a course material row.
router.delete("/materials/:id", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { error } = await req.supabase!.from("materials").delete().eq("id", req.params.id);
    if (error) throw badRequest(error.message);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
