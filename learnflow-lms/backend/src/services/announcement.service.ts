import type { SupabaseClient } from "@supabase/supabase-js";
import { announcementRepository } from "../repositories/announcement.repository";
import { mapSupabaseError } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class AnnouncementService {
  // Lists announcements for a course with pagination.
  async listByCourse(
    supabase: SupabaseClient,
    courseId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { data, count, error } = await announcementRepository.listByCourse(supabase, courseId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load announcements");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Creates a course announcement authored by the verified instructor/admin token.
  async create(
    supabase: SupabaseClient,
    courseId: string,
    authorId: string,
    payload: { title: string; body?: string | null }
  ) {
    const { data, error } = await announcementRepository.create(supabase, {
      course_id: courseId,
      author_id: authorId,
      title: payload.title,
      body: payload.body ?? null,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not post announcement");
    }
    return data;
  }

  // Updates an announcement.
  async update(
    supabase: SupabaseClient,
    announcementId: string,
    payload: { title?: string; body?: string | null }
  ) {
    const { data, error } = await announcementRepository.update(supabase, announcementId, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update announcement");
    }
    return data;
  }

  // Deletes an announcement.
  async delete(supabase: SupabaseClient, announcementId: string) {
    const { error } = await announcementRepository.deleteById(supabase, announcementId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete announcement");
    }
  }
}

export const announcementService = new AnnouncementService();
