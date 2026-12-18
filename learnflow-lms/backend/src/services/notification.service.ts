import type { SupabaseClient } from "@supabase/supabase-js";
import { notificationRepository } from "../repositories/notification.repository";
import { mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class NotificationService {
  // Lists the authenticated user's notifications with pagination and unread count.
  async listMine(
    supabase: SupabaseClient,
    userId: string,
    params: { page: number; pageSize: number; unreadOnly?: boolean }
  ) {
    const [listRes, countRes] = await Promise.all([
      notificationRepository.listByUser(supabase, userId, params),
      notificationRepository.countUnread(supabase, userId),
    ]);

    if (listRes.error) {
      throw mapSupabaseError(listRes.error, "Could not load notifications");
    }

    const items = listRes.data ?? [];
    return {
      data: items,
      meta: {
        ...buildPaginationMeta(params.page, params.pageSize, listRes.count ?? items.length),
        unreadCount: countRes.count ?? 0,
      },
    };
  }

  // Returns unread notification count for header/sidebar badge.
  async getUnreadCount(supabase: SupabaseClient, userId: string) {
    const { count, error } = await notificationRepository.countUnread(supabase, userId);
    if (error) {
      throw mapSupabaseError(error, "Could not count unread notifications");
    }
    return { unread: count ?? 0 };
  }

  // Marks one notification as read.
  async markRead(supabase: SupabaseClient, userId: string, notificationId: string) {
    const { data, error } = await notificationRepository.markRead(supabase, userId, notificationId);
    if (error || !data) {
      throw notFound("Notification not found");
    }
    return data;
  }

  // Marks all unread notifications as read.
  async markAllRead(supabase: SupabaseClient, userId: string) {
    const { error } = await notificationRepository.markAllRead(supabase, userId);
    if (error) {
      throw mapSupabaseError(error, "Could not mark notifications as read");
    }
    return { ok: true };
  }
}

export const notificationService = new NotificationService();
