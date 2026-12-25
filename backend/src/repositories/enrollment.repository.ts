import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class EnrollmentRepository {
  // Finds a course's enrollment configuration and publication status.
  async findCourseForEnrollment(supabase: SupabaseClient, courseId: string) {
    return supabase
      .from("courses")
      .select("id, enrollment, status")
      .eq("id", courseId)
      .single();
  }

  // Finds a student's enrollment in a specific course.
  async findStudentEnrollment(supabase: SupabaseClient, studentId: string, courseId: string) {
    return supabase
      .from("enrollments")
      .select("id, status, enrolled_at")
      .eq("student_id", studentId)
      .eq("course_id", courseId)
      .maybeSingle();
  }

  // Inserts a new enrollment row for a student with safe fallbacks for INSERT...RETURNING RLS mismatches.
  async create(supabase: SupabaseClient, studentId: string, courseId: string, status: "active" | "pending") {
    const primary = await supabase
      .from("enrollments")
      .insert({ student_id: studentId, course_id: courseId, status })
      .select("*")
      .single();

    if (!primary.error && primary.data) {
      return primary;
    }

    const msg = (primary.error?.message ?? "").toLowerCase();
    if (primary.error?.code === "42501" || msg.includes("row-level security")) {
      const plainInsert = await supabase
        .from("enrollments")
        .insert({ student_id: studentId, course_id: courseId, status });
      if (!plainInsert.error) {
        const fetched = await supabase
          .from("enrollments")
          .select("*")
          .eq("student_id", studentId)
          .eq("course_id", courseId)
          .maybeSingle();
        if (!fetched.error && fetched.data) {
          return { data: fetched.data, error: null };
        }
        return {
          data: {
            student_id: studentId,
            course_id: courseId,
            status,
            enrolled_at: new Date().toISOString(),
          },
          error: null,
        };
      }

      const rpc = await supabase.rpc("enroll_student_in_course", { p_course_id: courseId });
      if (!rpc.error && rpc.data) {
        return { data: rpc.data, error: null };
      }
    }

    return primary;
  }

  // Deletes the authenticated student's enrollment in a course.
  async withdraw(supabase: SupabaseClient, studentId: string, courseId: string) {
    return supabase
      .from("enrollments")
      .delete()
      .eq("student_id", studentId)
      .eq("course_id", courseId);
  }

  // Lists the authenticated student's enrollments with pagination.
  async listByStudent(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; status?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("enrollments")
      .select("*, courses(id, title, category, status)", { count: "exact" })
      .eq("student_id", studentId)
      .order("enrolled_at", { ascending: false })
      .range(from, to);

    if (params.status && params.status !== "all") {
      query = query.eq("status", params.status);
    }
    return query;
  }

  // Instructor/DeptHead: lists enrollments for a course with pagination and filtering.
  async listByCourse(
    supabase: SupabaseClient,
    courseId: string,
    params: { page: number; pageSize: number; status?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("enrollments")
      .select("*, profiles(id, full_name, email, user_code, study_year, section)", { count: "exact" })
      .eq("course_id", courseId)
      .order("enrolled_at", { ascending: false })
      .range(from, to);

    if (params.status && params.status !== "all") {
      query = query.eq("status", params.status);
    }
    const primary = await query;
    if (!primary.error) return primary;

    let fallback = supabase
      .from("enrollments")
      .select("*, profiles(id, full_name, email)", { count: "exact" })
      .eq("course_id", courseId)
      .order("enrolled_at", { ascending: false })
      .range(from, to);
    if (params.status && params.status !== "all") {
      fallback = fallback.eq("status", params.status);
    }
    return fallback;
  }

  // Instructor: updates an enrollment's status.
  async updateStatus(supabase: SupabaseClient, enrollmentId: string, status: "active" | "pending") {
    return supabase
      .from("enrollments")
      .update({ status })
      .eq("id", enrollmentId)
      .select("*")
      .single();
  }

  // Instructor: deletes an enrollment.
  async deleteById(supabase: SupabaseClient, enrollmentId: string) {
    return supabase.from("enrollments").delete().eq("id", enrollmentId);
  }

  // Marks a lesson complete for a student.
  async markLessonComplete(supabase: SupabaseClient, studentId: string, lessonId: string) {
    return supabase
      .from("lesson_progress")
      .upsert({ student_id: studentId, lesson_id: lessonId })
      .select("*")
      .single();
  }

  // Unmarks a lesson complete for a student.
  async unmarkLessonComplete(supabase: SupabaseClient, studentId: string, lessonId: string) {
    return supabase
      .from("lesson_progress")
      .delete()
      .eq("student_id", studentId)
      .eq("lesson_id", lessonId);
  }
}

export const enrollmentRepository = new EnrollmentRepository();
