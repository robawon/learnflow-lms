import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class StudyGroupRepository {
  // Lists accessible study groups with optional course or search filters.
  async list(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; courseId?: string; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("study_groups")
      .select("*, courses(id, title), profiles(id, full_name), study_group_members(student_id)", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.courseId) {
      query = query.eq("course_id", params.courseId);
    }
    if (params.q) {
      query = query.ilike("name", `%${params.q}%`);
    }

    return query;
  }

  // Finds a single study group with its course, owner, and members.
  async findById(supabase: SupabaseClient, groupId: string) {
    return supabase
      .from("study_groups")
      .select(
        "*, courses(id, title), profiles(id, full_name), study_group_members(student_id, profiles(id, full_name, role))"
      )
      .eq("id", groupId)
      .single();
  }

  // Creates a new study group owned by the verified user token.
  async create(
    supabase: SupabaseClient,
    payload: { owner_id: string; name: string; goal?: string | null; course_id?: string | null }
  ) {
    return supabase
      .from("study_groups")
      .insert({
        owner_id: payload.owner_id,
        name: payload.name,
        goal: payload.goal ?? null,
        course_id: payload.course_id ?? null,
      })
      .select("*")
      .single();
  }

  // Deletes a study group.
  async deleteById(supabase: SupabaseClient, groupId: string) {
    return supabase.from("study_groups").delete().eq("id", groupId);
  }

  // Joins the authenticated user to a study group.
  async join(supabase: SupabaseClient, groupId: string, studentId: string) {
    return supabase
      .from("study_group_members")
      .insert({ group_id: groupId, student_id: studentId })
      .select("*")
      .single();
  }

  // Removes the authenticated user from a study group.
  async leave(supabase: SupabaseClient, groupId: string, studentId: string) {
    return supabase
      .from("study_group_members")
      .delete()
      .eq("group_id", groupId)
      .eq("student_id", studentId);
  }
}

export const studyGroupRepository = new StudyGroupRepository();
