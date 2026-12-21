import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class InstructorApplicationRepository {
  // Returns the latest instructor application submitted by a user.
  async findLatestByUser(supabase: SupabaseClient, userId: string) {
    return supabase
      .from("instructor_applications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
  }

  // Returns all instructor applications submitted by a user (decision history).
  async listByUser(supabase: SupabaseClient, userId: string) {
    return supabase
      .from("instructor_applications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
  }

  // Attaches or replaces the CV path on a user's pending application.
  async updatePendingCv(supabase: SupabaseClient, userId: string, cvPath: string) {
    return supabase
      .from("instructor_applications")
      .update({ cv_path: cvPath })
      .eq("user_id", userId)
      .eq("status", "pending")
      .select("*")
      .single();
  }

  // Calls the atomic SQL RPC allowing a rejected applicant to submit a new application.
  async reapplyViaRpc(
    supabase: SupabaseClient,
    payload: {
      institution: string;
      department: string;
      qualifications: string;
      bio: string;
      reason?: string | null;
      cv_path?: string | null;
    }
  ) {
    return supabase.rpc("submit_instructor_reapplication", {
      p_institution: payload.institution,
      p_department: payload.department,
      p_qualifications: payload.qualifications,
      p_bio: payload.bio,
      p_reason: payload.reason ?? null,
      p_cv_path: payload.cv_path ?? null,
    });
  }

  // Admin: lists instructor applications with filtering, search, and pagination.
  async listForAdmin(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; status?: string; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("instructor_applications")
      .select(
        "*, applicant:profiles!instructor_applications_user_id_fkey(id, full_name, email, avatar_url, status, role), reviewer:profiles!instructor_applications_reviewed_by_fkey(id, full_name, email)",
        { count: "exact" }
      )
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.status && params.status !== "all") {
      query = query.eq("status", params.status);
    }
    if (params.q) {
      query = query.or(
        `institution.ilike.%${params.q}%,department.ilike.%${params.q}%,qualifications.ilike.%${params.q}%`
      );
    }

    return query;
  }

  // Admin: counts pending applications for the sidebar badge.
  async countPending(supabase: SupabaseClient) {
    return supabase
      .from("instructor_applications")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
  }

  // Admin: gets full detail for one instructor application.
  async findByIdForAdmin(supabase: SupabaseClient, id: string) {
    return supabase
      .from("instructor_applications")
      .select(
        "*, applicant:profiles!instructor_applications_user_id_fkey(id, full_name, email, avatar_url, status, role, created_at), reviewer:profiles!instructor_applications_reviewed_by_fkey(id, full_name, email)"
      )
      .eq("id", id)
      .single();
  }

  // Admin: atomically approves or rejects an instructor application via Postgres RPC.
  async reviewViaRpc(
    supabase: SupabaseClient,
    id: string,
    decision: "approved" | "rejected",
    note?: string | null
  ) {
    return supabase.rpc("review_instructor_application", {
      application_id: id,
      decision,
      note: note ?? null,
    });
  }
}

export const instructorApplicationRepository = new InstructorApplicationRepository();
