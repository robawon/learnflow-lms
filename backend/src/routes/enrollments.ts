import { Router, Response } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import { badRequest } from "../utils/errors";

const router = Router();

const enrollmentStatusSchema = z.object({
  status: z.enum(["active", "pending"]),
});

// Enrolls the current student in a course (open -> active, approval -> pending).
router.post("/courses/:id/enroll", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data: course, error: cErr } = await req.supabase!
      .from("courses")
      .select("enrollment")
      .eq("id", req.params.id)
      .single();

    if (cErr || !course) throw badRequest("Course not found");
    const status = course.enrollment === "open" ? "active" : "pending";

    const { data, error } = await req.supabase!
      .from("enrollments")
      .insert({ course_id: req.params.id, student_id: req.user!.id, status })
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// Withdraws the current student from a course.
router.delete("/courses/:id/enroll", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { error } = await req.supabase!
      .from("enrollments")
      .delete()
      .eq("course_id", req.params.id)
      .eq("student_id", req.user!.id);

    if (error) throw badRequest(error.message);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// Lists the current student's enrollments.
router.get("/me/enrollments", requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("enrollments")
      .select("*, courses(id, title, category, status)")
      .eq("student_id", req.user!.id);

    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Instructor: lists all enrollments for a course.
router.get("/courses/:id/enrollments", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("enrollments")
      .select("*, profiles(id, full_name, email)")
      .eq("course_id", req.params.id);

    if (error) throw badRequest(error.message);
    res.json({ data: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// Instructor: approves or updates an enrollment status.
router.patch("/enrollments/:id", requireAuth, validate({ params: idParamSchema, body: enrollmentStatusSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("enrollments")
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

// Instructor: removes an enrollment.
router.delete("/enrollments/:id", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { error } = await req.supabase!.from("enrollments").delete().eq("id", req.params.id);
    if (error) throw badRequest(error.message);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// Marks a lesson as completed for the current student.
router.post("/lessons/:id/complete", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { data, error } = await req.supabase!
      .from("lesson_progress")
      .upsert({ lesson_id: req.params.id, student_id: req.user!.id })
      .select()
      .single();

    if (error) throw badRequest(error.message);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// Unmarks a lesson as completed for the current student.
router.delete("/lessons/:id/complete", requireAuth, validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { error } = await req.supabase!
      .from("lesson_progress")
      .delete()
      .eq("lesson_id", req.params.id)
      .eq("student_id", req.user!.id);

    if (error) throw badRequest(error.message);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
