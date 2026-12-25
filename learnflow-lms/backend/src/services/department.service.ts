import type { SupabaseClient } from "@supabase/supabase-js";
import { auditRepository } from "../repositories/audit.repository";
import { departmentRepository } from "../repositories/department.repository";
import { mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class DepartmentService {
  // Lists departments with search and pagination.
  async list(supabase: SupabaseClient, params: { page: number; pageSize: number; q?: string }) {
    const { data, count, error } = await departmentRepository.list(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load departments");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Creates a new department and records an audit log entry.
  async create(
    supabase: SupabaseClient,
    actorId: string,
    payload: { name: string; code: string }
  ) {
    const { data, error } = await departmentRepository.create(supabase, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create department");
    }
    await auditRepository
      .record(supabase, {
        actor_id: actorId,
        action: "department.create",
        entity_type: "department",
        entity_id: data.id,
        metadata: { name: data.name, code: data.code },
      })
      .then(() => undefined, () => undefined);
    return data;
  }

  // Updates an existing department and records an audit log entry.
  async update(
    supabase: SupabaseClient,
    actorId: string,
    departmentId: string,
    payload: { name?: string; code?: string }
  ) {
    const { data: existing } = await departmentRepository.findById(supabase, departmentId);
    if (!existing) {
      throw notFound("Department not found");
    }
    const { data, error } = await departmentRepository.update(supabase, departmentId, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update department");
    }
    await auditRepository
      .record(supabase, {
        actor_id: actorId,
        action: "department.update",
        entity_type: "department",
        entity_id: data.id,
        metadata: { before: { name: existing.name, code: existing.code }, after: { name: data.name, code: data.code } },
      })
      .then(() => undefined, () => undefined);
    return data;
  }

  // Deletes a department and records an audit log entry.
  async remove(supabase: SupabaseClient, actorId: string, departmentId: string) {
    const { data: existing } = await departmentRepository.findById(supabase, departmentId);
    if (!existing) {
      throw notFound("Department not found");
    }
    const { error } = await departmentRepository.remove(supabase, departmentId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete department");
    }
    await auditRepository
      .record(supabase, {
        actor_id: actorId,
        action: "department.delete",
        entity_type: "department",
        entity_id: departmentId,
        metadata: { name: existing.name, code: existing.code },
      })
      .then(() => undefined, () => undefined);
  }
}

export const departmentService = new DepartmentService();
