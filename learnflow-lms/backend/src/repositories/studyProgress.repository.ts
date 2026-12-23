import type { SupabaseClient } from "@supabase/supabase-js";

export interface StudyProgressSessionRow {
  status: string;
  actual_minutes: number | null;
  planned_start: string;
}

export class StudyProgressRepository {
  // Calls the SECURITY DEFINER Postgres RPC get_my_study_progress().
  async getProgressViaRpc(supabase: SupabaseClient) {
    return supabase.rpc("get_my_study_progress");
  }

  // Fallback query: loads completed/partial study sessions for the authenticated student.
  async listCompletedOrPartialSessions(supabase: SupabaseClient, studentId: string) {
    return supabase
      .from("study_sessions")
      .select("status, actual_minutes, planned_start")
      .eq("student_id", studentId)
      .in("status", ["completed", "partial"]);
  }

  // Fallback query: loads the student's weekly goal from planner_preferences.
  async getWeeklyGoalMinutes(supabase: SupabaseClient, studentId: string) {
    return supabase
      .from("planner_preferences")
      .select("weekly_goal_min")
      .eq("student_id", studentId)
      .maybeSingle();
  }
}

export const studyProgressRepository = new StudyProgressRepository();
