import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class AccountRequestRepository {
  // Lists account requests (scoped automatically by RLS: dept head sees own dept, admin sees all).
  async list(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; status?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize, 100);
    let query = supabase
      .from("account_requests")
      .select(
        "*, departments(id, name, code), requester:profiles!account_requests_requested_by_fkey(id, full_name, email, user_code), account_request_rows(id, status)",
        { count: "exact" }
      )
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.status && params.status !== "all") {
      query = query.eq("status", params.status);
    }

    return query;
  }

  // Loads a single request with all its rows (never contains passwords).
  async findByIdWithRows(supabase: SupabaseClient, requestId: string) {
    return supabase
      .from("account_requests")
      .select(
        "*, departments(id, name, code), requester:profiles!account_requests_requested_by_fkey(id, full_name, email, user_code), account_request_rows(*)"
      )
      .eq("id", requestId)
      .single();
  }

  // Creates a parent account request.
  async createRequest(
    supabase: SupabaseClient,
    payload: {
      department_id: string;
      requested_by: string;
      role: "student" | "instructor" | "department_head";
      note?: string | null;
    }
  ) {
    return supabase
      .from("account_requests")
      .insert({
        department_id: payload.department_id,
        requested_by: payload.requested_by,
        role: payload.role,
        note: payload.note ?? null,
        status: "pending",
      })
      .select("*")
      .single();
  }

  // Inserts rows linked to an account request.
  async insertRows(
    supabase: SupabaseClient,
    rows: Array<{
      request_id: string;
      full_name: string;
      contact_email: string | null;
      study_year: string | null;
      section: string | null;
      role: "student" | "instructor" | "department_head";
    }>
  ) {
    return supabase.from("account_request_rows").insert(rows).select("*");
  }

  // Updates parent request status and reviewer metadata.
  async updateRequestStatus(
    supabase: SupabaseClient,
    requestId: string,
    patch: {
      status: "pending" | "processing" | "completed" | "partially_completed" | "rejected";
      review_note?: string | null;
      reviewed_by?: string | null;
      reviewed_at?: string | null;
    }
  ) {
    return supabase
      .from("account_requests")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", requestId)
      .select("*")
      .single();
  }

  // Updates a single request row's provisioning outcome (never stores passwords).
  async updateRowOutcome(
    supabase: SupabaseClient,
    rowId: string,
    patch: {
      status: "created" | "skipped" | "failed";
      created_user_id?: string | null;
      user_code?: string | null;
      error_message?: string | null;
    }
  ) {
    return supabase.from("account_request_rows").update(patch).eq("id", rowId).select("*").single();
  }
}

export const accountRequestRepository = new AccountRequestRepository();
