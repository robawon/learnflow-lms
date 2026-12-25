import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile, UserRole } from "../types/models";
import { auditRepository } from "../repositories/audit.repository";
import { accountRequestRepository } from "../repositories/accountRequest.repository";
import {
  findExistingByContactEmail,
  isAdminProvisioningConfigured,
  provisionAccount,
  resetAccountPassword,
  type ProvisionedAccountResult,
} from "./adminAccounts";
import { badRequest, mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

interface RowInput {
  full_name: string;
  contact_email?: string | null;
  study_year?: string | null;
  section?: string | null;
  role?: "student" | "instructor" | "department_head";
}

export class AccountRequestService {
  // Lists account requests visible to caller under RLS with summarized row counts.
  async list(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; status?: string }
  ) {
    const { data, count, error } = await accountRequestRepository.list(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load account requests");
    }
    const items = (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      const rows = (r.account_request_rows as Array<{ status: string }> | null) ?? [];
      return {
        ...r,
        row_count: rows.length,
        created_count: rows.filter((x) => x.status === "created").length,
        skipped_count: rows.filter((x) => x.status === "skipped").length,
        failed_count: rows.filter((x) => x.status === "failed").length,
      };
    });
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Returns one account request and all its rows.
  async getDetail(supabase: SupabaseClient, requestId: string) {
    const { data, error } = await accountRequestRepository.findByIdWithRows(supabase, requestId);
    if (error || !data) {
      throw notFound("Account request not found");
    }
    return data;
  }

  // Department head (or admin) creates an account request with validated rows.
  async createRequest(
    supabase: SupabaseClient,
    actor: Profile,
    payload: {
      department_id?: string;
      role: "student" | "instructor" | "department_head";
      note?: string | null;
      rows: RowInput[];
    }
  ) {
    const departmentId = actor.role === "admin" ? payload.department_id ?? actor.department_id : actor.department_id;
    if (!departmentId) {
      throw badRequest("Your account must be assigned to a department before requesting accounts.");
    }

    const reqRes = await accountRequestRepository.createRequest(supabase, {
      department_id: departmentId,
      requested_by: actor.id,
      role: payload.role,
      note: payload.note ?? null,
    });
    if (reqRes.error || !reqRes.data) {
      throw mapSupabaseError(reqRes.error, "Could not create account request");
    }

    const rowsToInsert = payload.rows.map((r) => ({
      request_id: reqRes.data.id as string,
      full_name: r.full_name.trim(),
      contact_email: r.contact_email?.trim().toLowerCase() || null,
      study_year: r.study_year?.trim() || null,
      section: r.section?.trim() || null,
      role: r.role ?? payload.role,
    }));

    const rowsRes = await accountRequestRepository.insertRows(supabase, rowsToInsert);
    if (rowsRes.error) {
      throw mapSupabaseError(rowsRes.error, "Could not save account request rows");
    }

    await auditRepository
      .record(supabase, {
        actor_id: actor.id,
        action: "account_request.create",
        entity_type: "account_request",
        entity_id: reqRes.data.id,
        metadata: { department_id: departmentId, role: payload.role, row_count: rowsToInsert.length },
      })
      .then(() => undefined, () => undefined);

    return { ...reqRes.data, account_request_rows: rowsRes.data ?? [] };
  }

  // Admin: idempotently provisions pending rows in an account request.
  // Returns one-time generated credentials in memory for immediate CSV/PDF slip download.
  async processRequest(supabase: SupabaseClient, adminId: string, requestId: string) {
    if (!isAdminProvisioningConfigured()) {
      throw badRequest(
        "SUPABASE_SERVICE_ROLE_KEY is not configured on the backend yet. Add it to your backend environment variables to generate accounts."
      );
    }

    const detail = (await this.getDetail(supabase, requestId)) as {
      id: string;
      department_id: string;
      status: string;
      requested_by: string;
      role: UserRole;
      account_request_rows: Array<{
        id: string;
        full_name: string;
        contact_email: string | null;
        study_year: string | null;
        section: string | null;
        role: UserRole;
        status: string;
      }>;
    };

    if (detail.status === "rejected") {
      throw badRequest("Rejected requests cannot be processed.");
    }

    await accountRequestRepository.updateRequestStatus(supabase, requestId, {
      status: "processing",
      reviewed_by: adminId,
    });

    const credentials: ProvisionedAccountResult[] = [];
    let createdCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (const row of detail.account_request_rows ?? []) {
      if (row.status === "created" || row.status === "skipped") {
        skippedCount += 1;
        continue;
      }

      try {
        // Idempotency guard: skip duplicate contact email if account already exists.
        if (row.contact_email) {
          const existing = await findExistingByContactEmail(row.contact_email);
          if (existing) {
            await accountRequestRepository.updateRowOutcome(supabase, row.id, {
              status: "skipped",
              created_user_id: existing.id,
              user_code: existing.user_code,
              error_message: "Account already exists for this email",
            });
            skippedCount += 1;
            continue;
          }
        }

        const created = await provisionAccount({
          full_name: row.full_name,
          role: row.role,
          department_id: detail.department_id,
          contact_email: row.contact_email,
          study_year: row.study_year,
          section: row.section,
          created_by: adminId,
        });

        await accountRequestRepository.updateRowOutcome(supabase, row.id, {
          status: "created",
          created_user_id: created.user_id,
          user_code: created.user_code,
          error_message: null,
        });

        credentials.push(created);
        createdCount += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to provision account";
        await accountRequestRepository.updateRowOutcome(supabase, row.id, {
          status: "failed",
          error_message: message.slice(0, 400),
        });
        failedCount += 1;
      }
    }

    const finalStatus =
      failedCount > 0 ? "partially_completed" : "completed";

    await accountRequestRepository.updateRequestStatus(supabase, requestId, {
      status: finalStatus,
      reviewed_by: adminId,
      reviewed_at: new Date().toISOString(),
    });

    await auditRepository
      .record(supabase, {
        actor_id: adminId,
        action: "account_request.process",
        entity_type: "account_request",
        entity_id: requestId,
        metadata: { created_count: createdCount, skipped_count: skippedCount, failed_count: failedCount },
      })
      .then(() => undefined, () => undefined);

    return {
      request_id: requestId,
      status: finalStatus,
      created_count: createdCount,
      skipped_count: skippedCount,
      failed_count: failedCount,
      credentials,
    };
  }

  // Admin: rejects a pending account request with a note.
  async rejectRequest(supabase: SupabaseClient, adminId: string, requestId: string, note: string) {
    const existing = (await this.getDetail(supabase, requestId)) as { id: string; status: string };
    if (existing.status === "completed") {
      throw badRequest("Completed requests cannot be rejected.");
    }

    const { data, error } = await accountRequestRepository.updateRequestStatus(supabase, requestId, {
      status: "rejected",
      review_note: note,
      reviewed_by: adminId,
      reviewed_at: new Date().toISOString(),
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not reject request");
    }

    await auditRepository
      .record(supabase, {
        actor_id: adminId,
        action: "account_request.reject",
        entity_type: "account_request",
        entity_id: requestId,
        metadata: { note },
      })
      .then(() => undefined, () => undefined);

    return data;
  }

  // Admin: directly generates single or batch accounts without a department-head request.
  async provisionDirect(
    adminId: string,
    payload: {
      department_id?: string | null;
      role: UserRole;
      rows: RowInput[];
    }
  ) {
    if (!isAdminProvisioningConfigured()) {
      throw badRequest(
        "SUPABASE_SERVICE_ROLE_KEY is not configured on the backend yet. Add it to your backend environment variables to generate accounts."
      );
    }

    const credentials: ProvisionedAccountResult[] = [];
    const skipped: Array<{ full_name: string; contact_email: string | null; reason: string }> = [];
    const failed: Array<{ full_name: string; contact_email: string | null; reason: string }> = [];

    for (const row of payload.rows) {
      const contactEmail = row.contact_email?.trim().toLowerCase() || null;
      try {
        if (contactEmail) {
          const existing = await findExistingByContactEmail(contactEmail);
          if (existing) {
            skipped.push({
              full_name: row.full_name,
              contact_email: contactEmail,
              reason: `Already exists (${existing.user_code ?? "existing account"})`,
            });
            continue;
          }
        }
        const created = await provisionAccount({
          full_name: row.full_name,
          role: payload.role,
          department_id: payload.department_id ?? null,
          contact_email: contactEmail,
          study_year: row.study_year ?? null,
          section: row.section ?? null,
          created_by: adminId,
        });
        credentials.push(created);
      } catch (err) {
        failed.push({
          full_name: row.full_name,
          contact_email: contactEmail,
          reason: err instanceof Error ? err.message : "Failed to create account",
        });
      }
    }

    return {
      created_count: credentials.length,
      skipped_count: skipped.length,
      failed_count: failed.length,
      credentials,
      skipped,
      failed,
    };
  }

  // Admin: resets a user's password to a temporary CSPRNG password and revokes active sessions.
  async resetPassword(adminId: string, targetUserId: string) {
    if (adminId === targetUserId) {
      throw badRequest("Use Profile / Change password to change your own password.");
    }
    return resetAccountPassword(adminId, targetUserId);
  }
}

export const accountRequestService = new AccountRequestService();
