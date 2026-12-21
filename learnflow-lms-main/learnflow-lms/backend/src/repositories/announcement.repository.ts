import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class AnnouncementRepository {
  // Lists announcements for a course with pagination, newest first.
  async listByCourse(
    supabase: SupabaseClient,
    courseId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("announcements")
      .select("*, profiles(id, full_name)", { count: "exact" })
      .eq("course_id", courseId)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }

    return query;
  }

  // Inserts a new course announcement authored by the authenticated instructor/admin.
  async create(
    supabase: SupabaseClient,
    payload: { course_id: string; author_id: string; title: string; body?: string | null }
  ) {
    return supabase
      .from("announcements")
      .insert(payload)
      .select("*, profiles(id, full_name)")
      .single();
  }

  // Updates an existing announcement.
  async update(
    supabase: SupabaseClient,
    announcementId: string,
    payload: { title?: string; body?: string | null }
  ) {
    return supabase
      .from("announcements")
      .update(payload)
      .eq("id", announcementId)
      .select("*, profiles(id, full_name)")
      .single();
  }

  // Deletes an announcement.
  async deleteById(supabase: SupabaseClient, announcementId: string) {
    return supabase.from("announcements").delete().eq("id", announcementId);
  }
}

export const announcementRepository = new AnnouncementRepository();
