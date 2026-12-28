import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { courseService } from "../services/course.service";
import { buildGradebookCsv, type GradebookCompletionFilter } from "../services/gradebookCsv.service";

// Controller: lists published courses with search, category filter, sort, and pagination.
export async function listPublishedCourses(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q, category, sort } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
      category?: string;
      sort?: "newest" | "oldest" | "title";
    };
    const result = await courseService.listPublished(req.supabase!, { page, pageSize, q, category, sort });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: lists courses owned by the authenticated instructor.
export async function listMyInstructorCourses(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q } = req.query as unknown as { page: number; pageSize: number; q?: string };
    const result = await courseService.listMyInstructorCourses(req.supabase!, req.user!.id, { page, pageSize, q });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: gets a single course with modules, lessons, materials, and optional viewer enrollment.
export async function getCourseDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.getCourseDetail(req.supabase!, String(req.params.id), req.user?.id);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: creates a new course owned by the verified instructor.
export async function createCourse(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.createCourse(req.supabase!, req.user!.id, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates course details.
export async function updateCourse(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.updateCourse(req.supabase!, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates course publication status.
export async function updateCourseStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.updateCourseStatus(req.supabase!, String(req.params.id), req.body.status);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a course owned by the instructor or an admin.
export async function deleteCourse(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await courseService.deleteCourse(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: adds a module to a course.
export async function addModule(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.addModule(req.supabase!, String(req.params.id), req.body.title, req.body.position);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates a module's title or position.
export async function updateModule(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.updateModule(req.supabase!, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a module.
export async function deleteModule(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await courseService.deleteModule(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: adds a lesson to a module.
export async function addLesson(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.addLesson(req.supabase!, String(req.params.id), req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates a lesson's title, content, position, or required flag.
export async function updateLesson(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.updateLesson(req.supabase!, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a lesson.
export async function deleteLesson(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await courseService.deleteLesson(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: returns the aggregated gradebook for a course.
export async function getCourseGradebook(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.getCourseGradebook(req.supabase!, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: exports the filtered course gradebook as a formula-injection-safe CSV download.
export async function exportCourseGradebookCsv(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const gradebook = await courseService.getCourseGradebook(req.supabase!, String(req.params.id));
    const { q, year, section, completion } = req.query as unknown as {
      q?: string;
      year?: string;
      section?: string;
      completion?: GradebookCompletionFilter;
    };
    const { filename, csv } = buildGradebookCsv(gradebook, { q, year, section, completion });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

// Controller: lists materials for a course.
export async function listMaterials(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.listMaterials(req.supabase!, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: creates a material database record for a course.
export async function createMaterial(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await courseService.createMaterial(req.supabase!, String(req.params.id), req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a material and its storage file.
export async function deleteMaterial(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await courseService.deleteMaterial(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
