import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class StudyGroupRepository {
  // Lists accessible study groups with optional course or search filters, falling back if nested joins fail.
  async list(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; courseId?: string; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    const run = (selectExpr: string) => {
      let query = supabase
        .from("study_groups")
        .select(selectExpr, { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);

      if (params.courseId) {
        query = query.eq("course_id", params.courseId);
      }
      if (params.q) {
        query = query.ilike("name", `%${params.q}%`);
      }
      return query;
    };

    const primary = await run("*, courses(id, title), profiles(id, full_name), study_group_members(student_id)");
    if (!primary.error) {
      return {
        data: (primary.data ?? null) as unknown as Record<string, unknown>[] | null,
        count: primary.count,
        error: null,
      };
    }

    const fallback = await run("*");
    return {
      data: (fallback.data ?? null) as unknown as Record<string, unknown>[] | null,
      count: fallback.count,
      error: fallback.error,
    };
  }

  // Finds a single study group with its course, owner, and members, falling back to plain queries
  // if nested PostgREST joins fail due to RLS or schema cache differences.
  async findById(supabase: SupabaseClient, groupId: string) {
    const primary = await supabase
      .from("study_groups")
      .select(
        "*, courses(id, title), profiles(id, full_name), study_group_members(student_id, profiles(id, full_name, role))"
      )
      .eq("id", groupId)
      .single();

    if (!primary.error && primary.data) {
      return primary;
    }

    const base = await supabase.from("study_groups").select("*").eq("id", groupId).single();
    if (base.error || !base.data) {
      return base;
    }

    const group = base.data as Record<string, unknown>;
    const [courseRes, membersRes, ownerRes] = await Promise.all([
      group.course_id
        ? supabase.from("courses").select("id, title").eq("id", String(group.course_id)).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from("study_group_members").select("student_id").eq("group_id", groupId),
      group.owner_id
        ? supabase.from("profiles").select("id, full_name").eq("id", String(group.owner_id)).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const memberRows = (membersRes.data as Array<{ student_id: string }> | null) ?? [];
    return {
      data: {
        ...group,
        courses: courseRes.data ?? null,
        profiles: ownerRes.data ?? null,
        study_group_members: memberRows.map((m) => ({
          student_id: m.student_id,
          profiles: null,
        })),
      },
      error: null,
    };
  }

  // Creates a new study group owned by the verified user token, with safe fallback for INSERT...RETURNING RLS checks.
  async create(
    supabase: SupabaseClient,
    payload: { owner_id: string; name: string; goal?: string | null; course_id?: string | null }
  ) {
    const insertPayload = {
      owner_id: payload.owner_id,
      name: payload.name,
      goal: payload.goal ?? null,
      course_id: payload.course_id ?? null,
    };

    const primary = await supabase.from("study_groups").insert(insertPayload).select("*").single();
    if (!primary.error && primary.data) {
      return primary;
    }

    const msg = (primary.error?.message ?? "").toLowerCase();
    if (primary.error?.code === "42501" || msg.includes("row-level security")) {
      const plainInsert = await supabase.from("study_groups").insert(insertPayload);
      if (!plainInsert.error) {
        const fetched = await supabase
          .from("study_groups")
          .select("*")
          .eq("owner_id", payload.owner_id)
          .eq("name", payload.name)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!fetched.error && fetched.data) {
          return { data: fetched.data, error: null };
        }
      }
    }

    return primary;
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
