import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class AssignmentRepository {
  // Lists assignments visible to the current active user with pagination and filtering.
  async listVisible(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string; courseId?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("assignments")
      .select("*, courses(id, title)", { count: "exact" })
      .order("due_at", { ascending: true })
      .range(from, to);

    if (params.courseId) {
      query = query.eq("course_id", params.courseId);
    }
    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }

    return query;
  }

  // Fetches minimal course summary for course assignment header.
  async findCourseSummary(supabase: SupabaseClient, courseId: string) {
    return supabase.from("courses").select("id, title").eq("id", courseId).single();
  }

  // Lists assignments for a single course with submission counts and pagination.
  async listByCourse(
    supabase: SupabaseClient,
    courseId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("assignments")
      .select("*, submissions(count)", { count: "exact" })
      .eq("course_id", courseId)
      .order("due_at", { ascending: true })
      .range(from, to);

    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }

    return query;
  }

  // Finds one assignment with its parent course title and owner ID.
  async findById(supabase: SupabaseClient, assignmentId: string) {
    return supabase
      .from("assignments")
      .select("*, courses(id, title, instructor_id)")
      .eq("id", assignmentId)
      .single();
  }

  // Creates a new assignment in a course.
  async create(
    supabase: SupabaseClient,
    payload: {
      course_id: string;
      title: string;
      instructions?: string | null;
      due_at: string;
      max_score: number;
      allow_resubmit: boolean;
    }
  ) {
    return supabase.from("assignments").insert(payload).select("*").single();
  }

  // Updates an assignment's fields.
  async update(supabase: SupabaseClient, assignmentId: string, payload: Record<string, unknown>) {
    return supabase.from("assignments").update(payload).eq("id", assignmentId).select("*").single();
  }

  // Deletes an assignment.
  async deleteById(supabase: SupabaseClient, assignmentId: string) {
    return supabase.from("assignments").delete().eq("id", assignmentId);
  }

  // Lists a student's own submissions across assignments (oldest first so latest overrides in a Map).
  async listMySubmissions(supabase: SupabaseClient, studentId: string, assignmentIds?: string[]) {
    let query = supabase
      .from("submissions")
      .select("id, assignment_id, student_id, text_answer, file_path, submitted_at, score, feedback, graded_at")
      .eq("student_id", studentId)
      .order("submitted_at", { ascending: true });

    if (assignmentIds && assignmentIds.length > 0) {
      query = query.in("assignment_id", assignmentIds);
    }

    return query;
  }

  // Lists submissions made by one student for a specific assignment (newest first).
  async listMySubmissionsForAssignment(supabase: SupabaseClient, studentId: string, assignmentId: string) {
    return supabase
      .from("submissions")
      .select("*")
      .eq("assignment_id", assignmentId)
      .eq("student_id", studentId)
      .order("submitted_at", { ascending: false });
  }

  // Inserts a new student submission.
  async createSubmission(
    supabase: SupabaseClient,
    payload: {
      assignment_id: string;
      student_id: string;
      text_answer?: string | null;
      file_path?: string | null;
    }
  ) {
    return supabase.from("submissions").insert(payload).select("*").single();
  }

  // Instructor: lists paginated submissions for an assignment with student profile metadata.
  async listSubmissionsForAssignment(
    supabase: SupabaseClient,
    assignmentId: string,
    params: { page: number; pageSize: number }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    return supabase
      .from("submissions")
      .select("*, profiles(id, full_name, email)", { count: "exact" })
      .eq("assignment_id", assignmentId)
      .order("submitted_at", { ascending: false })
      .range(from, to);
  }

  // Finds a single submission joined with its parent assignment's max_score.
  async findSubmissionWithAssignment(supabase: SupabaseClient, submissionId: string) {
    return supabase
      .from("submissions")
      .select("id, student_id, assignment_id, assignments(id, title, max_score)")
      .eq("id", submissionId)
      .single();
  }

  // Saves a grade and feedback on a student submission.
  async gradeSubmission(
    supabase: SupabaseClient,
    submissionId: string,
    payload: { score: number; feedback?: string | null }
  ) {
    return supabase
      .from("submissions")
      .update({
        score: payload.score,
        feedback: payload.feedback ?? null,
        graded_at: new Date().toISOString(),
      })
      .eq("id", submissionId)
      .select("*")
      .single();
  }

  // Student grades summary: fetches active/completed enrollments with course modules & lessons.
  async listStudentCoursesWithLessons(supabase: SupabaseClient, studentId: string) {
    return supabase
      .from("enrollments")
      .select("course_id, status, courses(id, title, category, course_modules(id, lessons(id)))")
      .eq("student_id", studentId)
      .in("status", ["active", "completed"])
      .order("enrolled_at", { ascending: false });
  }

  // Lists all completed lesson IDs for the student.
  async listStudentCompletedLessons(supabase: SupabaseClient, studentId: string) {
    return supabase.from("lesson_progress").select("lesson_id").eq("student_id", studentId);
  }

  // Lists all assignments across the student's visible courses.
  async listAllVisibleAssignments(supabase: SupabaseClient) {
    return supabase
      .from("assignments")
      .select("id, course_id, title, due_at, max_score, courses(id, title)")
      .order("due_at", { ascending: true });
  }
}

export const assignmentRepository = new AssignmentRepository();
