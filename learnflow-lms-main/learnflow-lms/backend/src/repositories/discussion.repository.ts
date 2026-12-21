import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class DiscussionRepository {
  // Finds course summary for discussion headers.
  async findCourseSummary(supabase: SupabaseClient, courseId: string) {
    return supabase.from("courses").select("id, title, instructor_id").eq("id", courseId).single();
  }

  // Lists discussion posts for a course with pagination and optional reported filter.
  async listByCourse(
    supabase: SupabaseClient,
    courseId: string,
    params: { page: number; pageSize: number; q?: string; reportedOnly?: boolean }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("discussion_posts")
      .select("*, profiles(id, full_name, role)", { count: "exact" })
      .eq("course_id", courseId)
      .order("created_at", { ascending: true })
      .range(from, to);

    if (params.reportedOnly) {
      query = query.eq("reported", true);
    }
    if (params.q) {
      query = query.ilike("body", `%${params.q}%`);
    }

    return query;
  }

  // Lists discussion posts for a study group with pagination.
  async listByGroup(
    supabase: SupabaseClient,
    groupId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("discussion_posts")
      .select("*, profiles(id, full_name, role)", { count: "exact" })
      .eq("group_id", groupId)
      .order("created_at", { ascending: true })
      .range(from, to);

    if (params.q) {
      query = query.ilike("body", `%${params.q}%`);
    }

    return query;
  }

  // Admin: lists flagged/reported discussion posts across courses and study groups.
  async listReported(supabase: SupabaseClient, params: { page: number; pageSize: number }) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    return supabase
      .from("discussion_posts")
      .select("*, profiles(id, full_name, role), courses(id, title), study_groups(id, name)", { count: "exact" })
      .eq("reported", true)
      .order("created_at", { ascending: false })
      .range(from, to);
  }

  // Inserts a new discussion post in a course or study group.
  async create(
    supabase: SupabaseClient,
    payload: {
      course_id?: string | null;
      group_id?: string | null;
      parent_id?: string | null;
      author_id: string;
      body: string;
    }
  ) {
    return supabase
      .from("discussion_posts")
      .insert({
        course_id: payload.course_id ?? null,
        group_id: payload.group_id ?? null,
        parent_id: payload.parent_id ?? null,
        author_id: payload.author_id,
        body: payload.body,
      })
      .select("*, profiles(id, full_name, role)")
      .single();
  }

  // Updates a discussion post (body edit or moderation report clear).
  async update(
    supabase: SupabaseClient,
    postId: string,
    payload: { body?: string; reported?: boolean }
  ) {
    return supabase
      .from("discussion_posts")
      .update(payload)
      .eq("id", postId)
      .select("*, profiles(id, full_name, role)")
      .single();
  }

  // Flags a discussion post as reported via SECURITY DEFINER RPC.
  async report(supabase: SupabaseClient, postId: string) {
    return supabase.rpc("report_discussion_post", { p_post_id: postId });
  }

  // Deletes a discussion post.
  async deleteById(supabase: SupabaseClient, postId: string) {
    return supabase.from("discussion_posts").delete().eq("id", postId);
  }
}

export const discussionRepository = new DiscussionRepository();
