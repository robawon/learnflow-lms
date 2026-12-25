import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuditLogEntry } from "../types/models";
import { getPaginationRange } from "../utils/pagination";

export class AuditRepository {
  // Appends an immutable audit log entry for an authenticated actor (never throws to callers that ignore it).
  async record(
    supabase: SupabaseClient,
    payload: {
      actor_id: string;
      action: string;
      entity_type: string;
      entity_id?: string | null;
      metadata?: Record<string, unknown>;
    }
  ) {
    return supabase.from("audit_log").insert({
      actor_id: payload.actor_id,
      action: payload.action,
      entity_type: payload.entity_type,
      entity_id: payload.entity_id ?? null,
      metadata: payload.metadata ?? {},
    });
  }

  // Admin: lists audit log entries newest first with optional entityType/action/search filters.
  async list(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string; entityType?: string; action?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize, 200);
    let query = supabase
      .from("audit_log")
      .select(
        "id, actor_id, action, entity_type, entity_id, metadata, created_at, actor:profiles!audit_log_actor_id_fkey(id, full_name, email, user_code)",
        { count: "exact" }
      )
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.entityType) {
      query = query.eq("entity_type", params.entityType);
    }
    if (params.action) {
      query = query.eq("action", params.action);
    }
    if (params.q) {
      const safe = params.q.replace(/[,()%]/g, " ").trim();
      if (safe) {
        query = query.or(`action.ilike.%${safe}%,entity_type.ilike.%${safe}%,entity_id.ilike.%${safe}%`);
      }
    }

    const first = await query;
    if (!first.error) {
      return {
        data: (first.data as unknown as AuditLogEntry[] | null) ?? null,
        count: first.count,
        error: null,
      };
    }

    // Fallback without join if FK alias/column name isn't migrated yet.
    let fallback = supabase
      .from("audit_log")
      .select("id, actor_id, action, entity_type, entity_id, metadata, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (params.entityType) fallback = fallback.eq("entity_type", params.entityType);
    if (params.action) fallback = fallback.eq("action", params.action);

    const res = await fallback;
    return {
      data: (res.data as unknown as AuditLogEntry[] | null) ?? null,
      count: res.count,
      error: res.error,
    };
  }
}

export const auditRepository = new AuditRepository();
