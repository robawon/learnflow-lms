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

  // Detects missing-function errors when a SQL migration RPC has not yet been applied.
  private isMissingFunctionError(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false;
    if (error.code === "42883" || error.code === "PGRST202") return true;
    const msg = (error.message ?? "").toLowerCase();
    return msg.includes("admin_list_users") && (msg.includes("does not exist") || msg.includes("not found"));
  }

  // Sanitizes user search text so PostgREST .or() filter syntax stays valid.
  private sanitizeSearch(value?: string): string {
    return (value ?? "").replace(/[,()%]/g, " ").trim();
  }

  // Admin: lists user profiles via admin_list_users RPC when installed, falling back to RLS-scoped table query.
  async listUsers(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string; role?: UserRole | "all"; status?: AccountStatus | "all" }
  ) {
    const { pageSize, from, to } = getPaginationRange(params.page, params.pageSize, 500);
    const safeSearch = this.sanitizeSearch(params.q);
    const rpcRole = params.role && params.role !== "all" ? params.role : null;
    const rpcStatus = params.status && params.status !== "all" ? params.status : null;

    const rpcRes = await supabase.rpc("admin_list_users", {
      p_search: safeSearch || null,
      p_role: rpcRole,
      p_status: rpcStatus,
      p_limit: pageSize,
      p_offset: from,
    });

    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      const rows = rpcRes.data as Array<Profile & { total_count?: number | string }>;
      const total = rows.length > 0 ? Number(rows[0].total_count ?? rows.length) : 0;
      const cleaned = rows.map(({ total_count: _ignored, ...rest }) => rest as Profile);
      return { data: cleaned, count: Number.isFinite(total) ? total : cleaned.length, error: null };
    }

    if (rpcRes.error && !this.isMissingFunctionError(rpcRes.error)) {
      // Fall through to direct table query unless it's clearly unrelated, preserving table fallback resilience.
    }

    const runList = (columns: string) => {
      let query = supabase
        .from("profiles")
        .select(columns, { count: "exact" })
        .order("created_at", { ascending: false, nullsFirst: false })
        .range(from, to);

      if (rpcRole) {
        query = query.eq("role", rpcRole);
      }
      if (rpcStatus) {
        query = query.eq("status", rpcStatus);
      }
      if (safeSearch) {
        query = query.or(`full_name.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%`);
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
