import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountStatus, UserRole } from "../types/models";
import { profileRepository } from "../repositories/profile.repository";
import { courseRepository } from "../repositories/course.repository";
import { discussionRepository } from "../repositories/discussion.repository";
import { badRequest, mapSupabaseError } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class AdminService {
  // Lists users with search, role/status filtering, and pagination.
  async listUsers(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string; role?: UserRole | "all"; status?: AccountStatus | "all" }
  ) {
    const { data, count, error } = await profileRepository.listUsers(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not list users");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Updates a user's role (prevents admin from demoting themselves).
  async setUserRole(supabase: SupabaseClient, adminId: string, targetUserId: string, role: UserRole) {
    if (adminId === targetUserId) {
      throw badRequest("You cannot change your own role");
    }
    const { data, error } = await profileRepository.updateRole(supabase, targetUserId, role);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update user role");
    }
    return data;
  }

  // Suspends or reactivates a user account (prevents admin from suspending themselves).
  async setUserStatus(
    supabase: SupabaseClient,
    adminId: string,
    targetUserId: string,
    status: "active" | "suspended"
  ) {
    if (adminId === targetUserId) {
      throw badRequest("You cannot suspend your own account");
    }
    const { data, error } = await profileRepository.updateStatus(supabase, targetUserId, status);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update user status");
    }
    return data;
  }

  // Lists all courses across the platform with pagination and search.
  async listCourses(supabase: SupabaseClient, params: { page: number; pageSize: number; q?: string }) {
    const { data, count, error } = await courseRepository.listAllForAdmin(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not list courses");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Lists flagged/reported discussion posts across the platform for moderation.
  async listReportedPosts(supabase: SupabaseClient, params: { page: number; pageSize: number }) {
    const { data, count, error } = await discussionRepository.listReported(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not list reported posts");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }
}

export const adminService = new AdminService();
