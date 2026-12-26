
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class PlannerRepository {
  // Lists study methods with pagination and optional keyword filter.
  async listMethods(supabase: SupabaseClient, params: { page: number; pageSize: number; q?: string }) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("study_methods")
      .select("*", { count: "exact" })
      .order("name", { ascending: true })
      .range(from, to);

    if (params.q) {
      query = query.or(`name.ilike.%${params.q}%,description.ilike.%${params.q}%`);
    }

    return query;
  }
  // Reads the average rating and the number of ratings of every study method (SQL function).
  async methodRatingSummary(supabase: SupabaseClient) {
    return supabase.rpc("method_rating_summary");
  }
  // Loads all study methods and matching rules for the suggestion engine.
  async listMethodsAndRules(supabase: SupabaseClient) {
    const [methods, rules] = await Promise.all([
      supabase.from("study_methods").select("*").order("id", { ascending: true }),
      supabase.from("study_method_rules").select("*").order("id", { ascending: true }),
    ]);
    return { methods, rules };
  }

  // Finds assignment course link and deadline for session auto-suggestion.
  async findAssignmentTarget(supabase: SupabaseClient, assignmentId: string) {
    return supabase
      .from("assignments")
      .select("id, course_id, due_at")
      .eq("id", assignmentId)
      .single();
  }

  // Finds course kind for session auto-suggestion.
  async findCourseKind(supabase: SupabaseClient, courseId: string) {
    return supabase
      .from("courses")
      .select("id, kind")
      .eq("id", courseId)
      .single();
  }

  // Lists the current student's study sessions with pagination and filters.
  async listMySessions(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; q?: string; status?: string; courseId?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("study_sessions")
      .select("*, courses(title), study_methods(name)", { count: "exact" })
      .eq("student_id", studentId)
      .order("planned_start", { ascending: true })
      .range(from, to);

    if (params.status) {
      query = query.eq("status", params.status);
    }
    if (params.courseId) {
      query = query.eq("course_id", params.courseId);
    }
    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }

    return query;
  }

  // Creates a new planned study session.
  async createSession(supabase: SupabaseClient, payload: Record<string, unknown>) {
    return supabase
      .from("study_sessions")
      .insert(payload)
      .select("*, courses(title), study_methods(name)")
      .single();
  }

  // Finds a single study session with course and study method metadata.
  async findSessionById(supabase: SupabaseClient, sessionId: string) {
    return supabase
      .from("study_sessions")
      .select("*, courses(title), study_methods(id, slug, name, description, best_for, steps, min_minutes)")
      .eq("id", sessionId)
      .single();
  }

  // Lists materials attached to a study session.
  async listSessionAttachments(supabase: SupabaseClient, sessionId: string) {
    return supabase
      .from("session_materials")
      .select("id, material_id, personal_material_id, materials(id, title, file_path, file_type), personal_materials(id, title, file_path, file_type)")
      .eq("session_id", sessionId);
  }

  // Lists all materials belonging to a course so unattached items can be offered in the session room.
  async listCourseMaterials(supabase: SupabaseClient, courseId: string) {
    return supabase
      .from("materials")
      .select("id, title, file_path, file_type")
      .eq("course_id", courseId)
      .order("created_at", { ascending: false });
  }

  // Updates a study session (finish, mark missed, reschedule status).
  async updateSession(
    supabase: SupabaseClient,
    sessionId: string,
    payload: Record<string, unknown>
  ) {
    return supabase
      .from("study_sessions")
      .update(payload)
      .eq("id", sessionId)
      .select("*")
      .single();
  }

  // Deletes a study session by ID.
  async deleteSession(supabase: SupabaseClient, sessionId: string) {
    return supabase.from("study_sessions").delete().eq("id", sessionId);
  }

  // Upserts a student's 1-5 rating for the study method used in a session.
  async upsertMethodFeedback(
    supabase: SupabaseClient,
    payload: { session_id: string; student_id: string; method_id: number; rating: number }
  ) {
    return supabase
      .from("method_feedback")
      .upsert(payload, { onConflict: "session_id" })
      .select()
      .single();
  }

  // Inserts one or more session material attachment rows.
  async insertSessionMaterials(
    supabase: SupabaseClient,
    rows: Array<{ session_id: string; material_id?: string | null; personal_material_id?: string | null }>
  ) {
    return supabase.from("session_materials").insert(rows).select();
  }

  // Deletes an attachment row from a session.
  async deleteSessionMaterial(supabase: SupabaseClient, attachmentId: string) {
    return supabase.from("session_materials").delete().eq("id", attachmentId);
  }

  // Lists the student's personal uploaded materials with pagination and filters.
  async listPersonalMaterials(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; q?: string; courseId?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("personal_materials")
      .select("*", { count: "exact" })
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.courseId) {
      query = query.eq("course_id", params.courseId);
    }
    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }

    return query;
  }

  // Creates a personal material metadata record.
  async createPersonalMaterial(supabase: SupabaseClient, payload: Record<string, unknown>) {
    return supabase.from("personal_materials").insert(payload).select().single();
  }

  // Lists the student's study tasks with pagination and filters.
  async listStudyTasks(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; q?: string; status?: string; courseId?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("study_tasks")
      .select("*, courses(title)", { count: "exact" })
      .eq("student_id", studentId)
      .order("due_at", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.status) {
      query = query.eq("status", params.status);
    }
    if (params.courseId) {
      query = query.eq("course_id", params.courseId);
    }
    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }

    return query;
  }

  // Creates a personal study task.
  async createStudyTask(supabase: SupabaseClient, payload: Record<string, unknown>) {
    return supabase.from("study_tasks").insert(payload).select("*, courses(title)").single();
  }

  // Updates a personal study task.
  async updateStudyTask(supabase: SupabaseClient, taskId: string, payload: Record<string, unknown>) {
    return supabase
      .from("study_tasks")
      .update(payload)
      .eq("id", taskId)
      .select("*, courses(title)")
      .single();
  }

  // Deletes a personal study task.
  async deleteStudyTask(supabase: SupabaseClient, taskId: string) {
    return supabase.from("study_tasks").delete().eq("id", taskId);
  }

  // Reads the student's planner preferences row.
  async getPreferences(supabase: SupabaseClient, studentId: string) {
    return supabase
      .from("planner_preferences")
      .select("*")
      .eq("student_id", studentId)
      .maybeSingle();
  }

  // Upserts the student's planner preferences row.
  async upsertPreferences(supabase: SupabaseClient, payload: Record<string, unknown>) {
    return supabase
      .from("planner_preferences")
      .upsert(payload, { onConflict: "student_id" })
      .select()
      .single();
  }

  // Deletes a personal material metadata row owned by the student.
  async deletePersonalMaterial(supabase: SupabaseClient, materialId: string) {
    return supabase.from("personal_materials").delete().eq("id", materialId);
  }

  // Lists weekly study availability slots for the student with pagination and weekday filter.
  async listAvailability(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; weekday?: number }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("study_availability")
      .select("*", { count: "exact" })
      .eq("student_id", studentId)
      .order("weekday", { ascending: true })
      .order("start_time", { ascending: true })
      .range(from, to);

    if (params.weekday !== undefined) {
      query = query.eq("weekday", params.weekday);
    }

    return query;
  }

  // Creates a weekly study availability window.
  async createAvailability(supabase: SupabaseClient, payload: Record<string, unknown>) {
    return supabase.from("study_availability").insert(payload).select().single();
  }

  // Deletes a weekly study availability window.
  async deleteAvailability(supabase: SupabaseClient, slotId: string) {
    return supabase.from("study_availability").delete().eq("id", slotId);
  }
}

export const plannerRepository = new PlannerRepository();

