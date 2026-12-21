import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class NotificationRepository {
  // Lists the authenticated user's notifications with pagination and optional unread filter.
  async listByUser(
    supabase: SupabaseClient,
    userId: string,
    params: { page: number; pageSize: number; unreadOnly?: boolean }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("notifications")
      .select("*", { count: "exact" })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.unreadOnly) {
      query = query.eq("is_read", false);
    }

    return query;
  }

  // Counts unread notifications for the authenticated user.
  async countUnread(supabase: SupabaseClient, userId: string) {
    return supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("is_read", false);
  }

  // Marks one notification as read for the authenticated user.
  async markRead(supabase: SupabaseClient, userId: string, notificationId: string) {
    return supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", notificationId)
      .eq("user_id", userId)
      .select("*")
      .single();
  }

  // Marks all unread notifications as read for the authenticated user.
  async markAllRead(supabase: SupabaseClient, userId: string) {
    return supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("is_read", false);
  }
}

export const notificationRepository = new NotificationRepository();
