import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class CourseRepository {
  // Lists published courses with search, category filter, sorting, and pagination.
  async listPublished(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string; category?: string; sort?: "newest" | "oldest" | "title" }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("courses")
      .select("id, instructor_id, title, description, category, kind, enrollment, status, min_quiz_score, created_at", {
        count: "exact",
      })
      .eq("status", "published")
      .range(from, to);

    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }
    if (params.category && params.category !== "All") {
      query = query.eq("category", params.category);
    }

    if (params.sort === "oldest") {
      query = query.order("created_at", { ascending: true });
    } else if (params.sort === "title") {
      query = query.order("title", { ascending: true });
    } else {
      query = query.order("created_at", { ascending: false });
    }

    return query;
  }

  // Lists courses owned by the authenticated instructor.
  async listByInstructor(
    supabase: SupabaseClient,
    instructorId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("courses")
      .select("id, instructor_id, title, description, category, kind, enrollment, status, min_quiz_score, created_at", {
        count: "exact",
      })
      .eq("instructor_id", instructorId)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }

    return query;
  }

  // Admin: lists all courses on the platform with pagination and search.
  async listAllForAdmin(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("courses")
      .select("*, profiles(full_name, email)", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }

    return query;
  }

  // Fetches a single course with its modules, lessons, and materials.
  async findByIdWithContent(supabase: SupabaseClient, courseId: string) {
    return supabase
      .from("courses")
      .select("*, course_modules(*, lessons(*)), materials(*)")
      .eq("id", courseId)
      .single();
  }

  // Creates a new draft course for the authenticated instructor.
  async create(supabase: SupabaseClient, instructorId: string, payload: Record<string, unknown>) {
    return supabase
      .from("courses")
      .insert({ ...payload, instructor_id: instructorId, status: "draft" })
      .select("*")
      .single();
  }

  // Updates course details.
  async update(supabase: SupabaseClient, courseId: string, payload: Record<string, unknown>) {
    return supabase.from("courses").update(payload).eq("id", courseId).select("*").single();
  }

  // Updates course publication status.
  async updateStatus(supabase: SupabaseClient, courseId: string, status: "draft" | "published" | "archived") {
    return supabase.from("courses").update({ status }).eq("id", courseId).select("*").single();
  }

  // Deletes a course by ID.
  async deleteById(supabase: SupabaseClient, courseId: string) {
    return supabase.from("courses").delete().eq("id", courseId);
  }

  // Counts modules in a course for auto-positioning.
  async countModules(supabase: SupabaseClient, courseId: string) {
    return supabase.from("course_modules").select("id", { count: "exact", head: true }).eq("course_id", courseId);
  }

  // Creates a module inside a course.
  async createModule(supabase: SupabaseClient, courseId: string, title: string, position: number) {
    return supabase.from("course_modules").insert({ course_id: courseId, title, position }).select("*").single();
  }

  // Updates a module's title or position.
  async updateModule(
    supabase: SupabaseClient,
    moduleId: string,
    payload: { title?: string; position?: number }
  ) {
    return supabase.from("course_modules").update(payload).eq("id", moduleId).select("*").single();
  }

  // Deletes a module.
  async deleteModule(supabase: SupabaseClient, moduleId: string) {
    return supabase.from("course_modules").delete().eq("id", moduleId);
  }

  // Counts lessons in a module for auto-positioning.
  async countLessons(supabase: SupabaseClient, moduleId: string) {
    return supabase.from("lessons").select("id", { count: "exact", head: true }).eq("module_id", moduleId);
  }

  // Creates a lesson inside a module.
  async createLesson(
    supabase: SupabaseClient,
    moduleId: string,
    payload: { title: string; content?: string | null; position: number; required?: boolean }
  ) {
    return supabase
      .from("lessons")
      .insert({ module_id: moduleId, ...payload })
      .select("*")
      .single();
  }

  // Updates a lesson's title, content, position, or required flag.
  async updateLesson(
    supabase: SupabaseClient,
    lessonId: string,
    payload: { title?: string; content?: string | null; position?: number; required?: boolean }
  ) {
    return supabase.from("lessons").update(payload).eq("id", lessonId).select("*").single();
  }

  // Deletes a lesson.
  async deleteLesson(supabase: SupabaseClient, lessonId: string) {
    return supabase.from("lessons").delete().eq("id", lessonId);
  }

  // Finds which lessons in a course the given student has completed.
  async findCompletedLessonIds(supabase: SupabaseClient, studentId: string, lessonIds: string[]) {
    if (lessonIds.length === 0) return { data: [] as Array<{ lesson_id: string }>, error: null };
    return supabase
      .from("lesson_progress")
      .select("lesson_id")
      .eq("student_id", studentId)
      .in("lesson_id", lessonIds);
  }

  // Lists active or completed students enrolled in a course for the gradebook.
  async listActiveStudents(supabase: SupabaseClient, courseId: string) {
    return supabase
      .from("enrollments")
      .select("student_id, status, enrolled_at, profiles(id, full_name, email)")
      .eq("course_id", courseId)
      .in("status", ["active", "completed"])
      .order("enrolled_at", { ascending: true });
  }

  // Lists all lesson progress entries for a set of lesson IDs.
  async listLessonProgressForLessons(supabase: SupabaseClient, lessonIds: string[]) {
    if (lessonIds.length === 0) return { data: [] as Array<{ student_id: string; lesson_id: string }>, error: null };
    return supabase.from("lesson_progress").select("student_id, lesson_id").in("lesson_id", lessonIds);
  }

  // Lists assignments for a course's gradebook.
  async listAssignmentsForGradebook(supabase: SupabaseClient, courseId: string) {
    return supabase
      .from("assignments")
      .select("id, title, due_at, max_score")
      .eq("course_id", courseId)
      .order("due_at", { ascending: true });
  }

  // Lists submissions across a set of assignment IDs for gradebook aggregation.
  async listSubmissionsForAssignments(supabase: SupabaseClient, assignmentIds: string[]) {
    if (assignmentIds.length === 0) {
      return {
        data: [] as Array<{
          id: string;
          assignment_id: string;
          student_id: string;
          score: number | null;
          graded_at: string | null;
          submitted_at: string;
        }>,
        error: null,
      };
    }
    return supabase
      .from("submissions")
      .select("id, assignment_id, student_id, score, graded_at, submitted_at")
      .in("assignment_id", assignmentIds)
      .order("submitted_at", { ascending: true });
  }

  // Lists materials for a course.
  async listMaterials(supabase: SupabaseClient, courseId: string) {
    return supabase.from("materials").select("*").eq("course_id", courseId).order("created_at", { ascending: false });
  }

  // Inserts a material record for a course.
  async createMaterial(
    supabase: SupabaseClient,
    courseId: string,
    payload: { module_id?: string | null; title: string; file_path: string; file_type?: string | null }
  ) {
    return supabase
      .from("materials")
      .insert({ course_id: courseId, ...payload })
      .select("*")
      .single();
  }

  // Finds a single material by ID.
  async findMaterialById(supabase: SupabaseClient, materialId: string) {
    return supabase.from("materials").select("*").eq("id", materialId).single();
  }

  // Deletes a material row.
  async deleteMaterial(supabase: SupabaseClient, materialId: string) {
    return supabase.from("materials").delete().eq("id", materialId);
  }
}

export const courseRepository = new CourseRepository();
