import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile, UserRole, AccountStatus } from "../types/models";
import { getPaginationRange } from "../utils/pagination";

export class ProfileRepository {
  // Fetches a single profile by user ID.
  async findById(supabase: SupabaseClient, userId: string): Promise<Profile | null> {
    const { data, error } = await this.findByIdWithError(supabase, userId);
    if (error) return null;
    return data;
  }

  // Fetches a single profile by user ID while preserving any database error for diagnostics.
  async findByIdWithError(supabase: SupabaseClient, userId: string) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at")
      .eq("id", userId)
      .single();

    return { data: (data as Profile | null) ?? null, error };
  }

  // Updates editable fields on the authenticated user's own profile.
  async updateOwn(
    supabase: SupabaseClient,
    userId: string,
    payload: {
      full_name?: string;
      bio?: string | null;
      department?: string | null;
      study_year?: string | null;
      avatar_url?: string | null;
    }
  ) {
    return supabase
      .from("profiles")
      .update(payload)
      .eq("id", userId)
      .select("id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at")
      .single();
  }

  // Admin: lists user profiles with search, role/status filtering, and pagination.
  async listUsers(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string; role?: UserRole | "all"; status?: AccountStatus | "all" }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("profiles")
      .select("id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.role && params.role !== "all") {
      query = query.eq("role", params.role);
    }
    if (params.status && params.status !== "all") {
      query = query.eq("status", params.status);
    }
    if (params.q) {
      query = query.or(`full_name.ilike.%${params.q}%,email.ilike.%${params.q}%`);
    }

    return query;
  }

  // Admin: updates a user's role.
  async updateRole(supabase: SupabaseClient, userId: string, role: UserRole) {
    return supabase
      .from("profiles")
      .update({ role })
      .eq("id", userId)
      .select("id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at")
      .single();
  }

  // Admin: updates a user's status.
  async updateStatus(supabase: SupabaseClient, userId: string, status: "active" | "suspended") {
    return supabase
      .from("profiles")
      .update({ status })
      .eq("id", userId)
      .select("id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at")
      .single();
  }
}

export const profileRepository = new ProfileRepository();
