import type { SupabaseClient } from "@supabase/supabase-js";
import type { Department } from "../types/models";
import { getPaginationRange } from "../utils/pagination";

export class DepartmentRepository {
  // Lists all departments ordered alphabetically by name with optional search filter.
  async list(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize, 200);
    let query = supabase
      .from("departments")
      .select("id, name, code, created_at, updated_at", { count: "exact" })
      .order("name", { ascending: true })
      .range(from, to);

    if (params.q) {
      const safe = params.q.replace(/[,()%]/g, " ").trim();
      if (safe) {
        query = query.or(`name.ilike.%${safe}%,code.ilike.%${safe}%`);
      }
    }

    const res = await query;
    return {
      data: (res.data as Department[] | null) ?? null,
      count: res.count,
      error: res.error,
    };
  }

  // Finds a department by ID.
  async findById(supabase: SupabaseClient, id: string) {
    const res = await supabase
      .from("departments")
      .select("id, name, code, created_at, updated_at")
      .eq("id", id)
      .single();
    return { data: (res.data as Department | null) ?? null, error: res.error };
  }

  // Creates a new department.
  async create(supabase: SupabaseClient, payload: { name: string; code: string }) {
    const res = await supabase
      .from("departments")
      .insert({
        name: payload.name.trim(),
        code: payload.code.trim().toUpperCase(),
      })
      .select("id, name, code, created_at, updated_at")
      .single();
    return { data: (res.data as Department | null) ?? null, error: res.error };
  }

  // Updates an existing department's name and/or code.
  async update(supabase: SupabaseClient, id: string, payload: { name?: string; code?: string }) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (payload.name !== undefined) patch.name = payload.name.trim();
    if (payload.code !== undefined) patch.code = payload.code.trim().toUpperCase();

    const res = await supabase
      .from("departments")
      .update(patch)
      .eq("id", id)
      .select("id, name, code, created_at, updated_at")
      .single();
    return { data: (res.data as Department | null) ?? null, error: res.error };
  }

  // Deletes a department by ID.
  async remove(supabase: SupabaseClient, id: string) {
    return supabase.from("departments").delete().eq("id", id);
  }
}

export const departmentRepository = new DepartmentRepository();
