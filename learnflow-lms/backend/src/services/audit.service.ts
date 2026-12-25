import type { SupabaseClient } from "@supabase/supabase-js";
import { auditRepository } from "../repositories/audit.repository";
import { mapSupabaseError } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class AuditService {
  // Admin: lists append-only audit log entries with pagination and optional filters.
  async list(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string; entityType?: string; action?: string }
  ) {
    const { data, count, error } = await auditRepository.list(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load audit log");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }
}

export const auditService = new AuditService();
