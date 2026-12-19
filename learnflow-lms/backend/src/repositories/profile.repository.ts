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

  // Calls the SECURITY DEFINER ensure_own_profile RPC so RLS-protected profile creation uses auth.uid().
  async ensureOwnProfileViaRpc(supabase: SupabaseClient) {
    const { data, error } = await supabase.rpc("ensure_own_profile");
    return { data: (data as Profile | null) ?? null, error };
  }

  // Attempts a direct profile insert using only server-verified Auth user metadata (always role 'student').
  async insertOwnProfileFallback(
    supabase: SupabaseClient,
    payload: {
      id: string;
      email: string | null;
      full_name: string;
      requested_role: "student" | "instructor";
      status: "active" | "pending";
      department: string | null;
      study_year: string | null;
      bio: string | null;
    }
  ) {
    const { data, error } = await supabase
      .from("profiles")
      .insert({
        id: payload.id,
        email: payload.email,
        full_name: payload.full_name,
        role: "student",
        status: payload.status,
        requested_role: payload.requested_role,
        department: payload.department,
        study_year: payload.study_year,
        bio: payload.bio,
      })
      .select("id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at")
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

  // Detects missing-column errors when extended profile columns have not yet been migrated.
  private isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false;
    if (error.code === "42703" || error.code === "PGRST204") return true;
    const msg = (error.message ?? "").toLowerCase();
    return msg.includes("column") && (msg.includes("does not exist") || msg.includes("schema cache"));
  }

  // Admin: lists user profiles with search, role/status filtering, and pagination.
  async listUsers(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string; role?: UserRole | "all"; status?: AccountStatus | "all" }
  ) {
    const runList = (columns: string) => {
      const { from, to } = getPaginationRange(params.page, params.pageSize);
      let query = supabase
        .from("profiles")
        .select(columns, { count: "exact" })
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
    };

    const fullCols =
      "id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at";
    const coreCols = "id, full_name, email, role, status, avatar_url, created_at";

    const first = await runList(fullCols);
    if (this.isMissingColumnError(first.error)) {
      return runList(coreCols);
    }
    return first;
  }

  // Admin: updates a user's role.
  async updateRole(supabase: SupabaseClient, userId: string, role: UserRole) {
    const fullCols =
      "id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at";
    const coreCols = "id, full_name, email, role, status, avatar_url, created_at";

    const first = await supabase
      .from("profiles")
      .update({ role })
      .eq("id", userId)
      .select(fullCols)
      .single();

    if (this.isMissingColumnError(first.error)) {
      return supabase.from("profiles").update({ role }).eq("id", userId).select(coreCols).single();
    }
    return first;
  }

  // Admin: updates a user's status.
  async updateStatus(supabase: SupabaseClient, userId: string, status: "active" | "suspended") {
    const fullCols =
      "id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at";
    const coreCols = "id, full_name, email, role, status, avatar_url, created_at";

    const first = await supabase
      .from("profiles")
      .update({ status })
      .eq("id", userId)
      .select(fullCols)
      .single();

    if (this.isMissingColumnError(first.error)) {
      return supabase.from("profiles").update({ status }).eq("id", userId).select(coreCols).single();
    }
    return first;
  }
}

export const profileRepository = new ProfileRepository();
