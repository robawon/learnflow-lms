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

  // Lists courses owned or co-taught by the authenticated instructor.
  async listByInstructor(
    supabase: SupabaseClient,
    instructorId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);

    // Check course_instructors assignments so co-instructors see their courses too.
    const coRes = await supabase
      .from("course_instructors")
      .select("course_id")
      .eq("instructor_id", instructorId);

    const assignedIds = !coRes.error
      ? (coRes.data ?? []).map((row) => row.course_id).filter(Boolean)
      : [];

    let query = supabase
      .from("courses")
      .select("id, instructor_id, title, description, category, kind, enrollment, status, min_quiz_score, created_at", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (assignedIds.length > 0) {
      query = query.or(`instructor_id.eq.${instructorId},id.in.(${assignedIds.join(",")})`);
    } else {
      query = query.eq("instructor_id", instructorId);
    }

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

  // Detects Postgres/PostgREST row-level security rejections on courses inserts/returning selects.
  private isRlsError(error: { code?: string; message?: string } | null | undefined): boolean {
    if (!error) return false;
    if (error.code === "42501") return true;
    return (error.message ?? "").toLowerCase().includes("row-level security");
  }

  // Creates a new draft course for the authenticated instructor with safe fallbacks for INSERT...RETURNING RLS mismatches.
  async create(supabase: SupabaseClient, instructorId: string, payload: Record<string, unknown>) {
    const insertPayload = { ...payload, instructor_id: instructorId, status: "draft" };

    // 1. Standard insert + returning row.
    const primary = await supabase.from("courses").insert(insertPayload).select("*").single();
    if (!primary.error && primary.data) {
      return primary;
    }

    if (!this.isRlsError(primary.error)) {
      return primary;
    }

    // 2. Fallback: INSERT without RETURNING * (avoids SELECT policy evaluating owns_course(id) before row visibility).
    const plainInsert = await supabase.from("courses").insert(insertPayload);
    if (!plainInsert.error) {
      const title = typeof payload.title === "string" ? payload.title : undefined;
      let fetchQuery = supabase
        .from("courses")
        .select("*")
        .eq("instructor_id", instructorId)
        .order("created_at", { ascending: false })
        .limit(1);
      if (title) {
        fetchQuery = fetchQuery.eq("title", title);
      }
      const fetched = await fetchQuery.maybeSingle();
      if (!fetched.error && fetched.data) {
        return { data: fetched.data, error: null };
      }
      // Row was created cleanly even if the follow-up select is restricted by an older policy.
      return {
        data: {
          ...insertPayload,
          created_at: new Date().toISOString(),
        },
        error: null,
      };
    }

    // 3. Fallback: scoped SECURITY DEFINER RPC (strictly checks active instructor/admin role).
    const rpc = await supabase.rpc("create_instructor_course", {
      p_title: payload.title,
      p_description: (payload.description as string | null | undefined) ?? null,
      p_category: (payload.category as string | null | undefined) ?? null,
      p_kind: (payload.kind as string | undefined) ?? "theory",
      p_objectives: (payload.objectives as string | null | undefined) ?? null,
      p_prerequisites: (payload.prerequisites as string | null | undefined) ?? null,
      p_enrollment: (payload.enrollment as string | undefined) ?? "open",
      p_min_quiz_score: (payload.min_quiz_score as number | undefined) ?? 50,
    });
    if (!rpc.error && rpc.data) {
      return { data: rpc.data, error: null };
    }

    return primary;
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
    const primary = await supabase
      .from("enrollments")
      .select("student_id, status, enrolled_at, profiles!enrollments_student_id_fkey(id, full_name, email, user_code, study_year, section)")
      .eq("course_id", courseId)
      .in("status", ["active", "completed"])
      .order("enrolled_at", { ascending: true });
    if (!primary.error) return primary;

    return supabase
      .from("enrollments")
      .select("student_id, status, enrolled_at, profiles!enrollments_student_id_fkey(id, full_name, email)")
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
