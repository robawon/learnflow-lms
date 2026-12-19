import type { SupabaseClient } from "@supabase/supabase-js";
import { instructorApplicationRepository } from "../repositories/instructorApplication.repository";
import { fileRepository } from "../repositories/file.repository";
import { badRequest, mapSupabaseError, notFound } from "../utils/errors";
import { triggerEmailHook } from "../utils/notifications";
import { buildPaginationMeta } from "../utils/pagination";

export class InstructorApplicationService {
  // Returns the applicant's latest application and decision history with signed CV URL.
  async getMyApplication(supabase: SupabaseClient, userId: string) {
    const { data: history, error } = await instructorApplicationRepository.listByUser(supabase, userId);
    if (error) {
      throw mapSupabaseError(error, "Could not load application");
    }

    const items = history ?? [];
    const latest = items[0] ?? null;
    let cvSignedUrl: string | null = null;
    if (latest?.cv_path) {
      try {
        const { data: signed } = await fileRepository.createSignedDownloadUrl(
          supabase,
          "instructor-cvs",
          latest.cv_path,
          3600
        );
        cvSignedUrl = signed?.signedUrl ?? null;
      } catch {
        cvSignedUrl = null;
      }
    }

    return {
      latest: latest ? { ...latest, cv_signed_url: cvSignedUrl } : null,
      history: items,
    };
  }

  // Attaches a CV PDF storage path to the applicant's pending application.
  async attachPendingCv(supabase: SupabaseClient, userId: string, cvPath: string) {
    if (!cvPath.startsWith(`${userId}/`) || !cvPath.toLowerCase().endsWith(".pdf")) {
      throw badRequest("CV must be a PDF stored in your private folder");
    }

    const { data, error } = await instructorApplicationRepository.updatePendingCv(supabase, userId, cvPath);
    if (error || !data) {
      throw mapSupabaseError(error, "No pending application found to update");
    }
    return data;
  }

  // Submits a fresh application for a rejected instructor via atomic RPC.
  async reapply(
    supabase: SupabaseClient,
    userId: string,
    payload: {
      institution: string;
      department: string;
      qualifications: string;
      bio: string;
      reason?: string | null;
      cv_path?: string | null;
    }
  ) {
    if (payload.cv_path && (!payload.cv_path.startsWith(`${userId}/`) || !payload.cv_path.toLowerCase().endsWith(".pdf"))) {
      throw badRequest("CV must be a PDF stored in your private folder");
    }

    const { data, error } = await instructorApplicationRepository.reapplyViaRpc(supabase, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not submit reapplication");
    }

    await triggerEmailHook({
      type: "instructor_application",
      recipientUserId: "admins",
      subject: "Instructor reapplication submitted",
    });

    return data;
  }

  // Admin: lists instructor applications with filtering, search, pagination, and pending count.
  async listForAdmin(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; status?: string; q?: string }
  ) {
    const [listRes, countRes] = await Promise.all([
      instructorApplicationRepository.listForAdmin(supabase, params),
      instructorApplicationRepository.countPending(supabase),
    ]);

    if (listRes.error) {
      throw mapSupabaseError(listRes.error, "Could not list instructor applications");
    }

    const items = await Promise.all(
      (listRes.data ?? []).map(async (row: Record<string, unknown>) => {
        let cvSignedUrl: string | null = null;
        if (typeof row.cv_path === "string" && row.cv_path.length > 0) {
          const { data: signed } = await fileRepository.createSignedDownloadUrl(
            supabase,
            "instructor-cvs",
            row.cv_path,
            3600
          );
          cvSignedUrl = signed?.signedUrl ?? null;
        }
        return { ...row, cv_signed_url: cvSignedUrl };
      })
    );

    return {
      data: items,
      meta: {
        ...buildPaginationMeta(params.page, params.pageSize, listRes.count ?? items.length),
        pendingCount: countRes.count ?? 0,
      },
    };
  }

  // Admin: returns the number of pending instructor applications for the sidebar badge.
  async getPendingCount(supabase: SupabaseClient) {
    const { count, error } = await instructorApplicationRepository.countPending(supabase);
    if (error) {
      throw mapSupabaseError(error, "Could not count pending applications");
    }
    return { pending: count ?? 0 };
  }

  // Admin: gets full details for a single instructor application including signed CV URL.
  async getDetailForAdmin(supabase: SupabaseClient, id: string) {
    const { data, error } = await instructorApplicationRepository.findByIdForAdmin(supabase, id);
    if (error || !data) {
      throw notFound("Instructor application not found");
    }

    let cvSignedUrl: string | null = null;
    if (data.cv_path) {
      const { data: signed } = await fileRepository.createSignedDownloadUrl(
        supabase,
        "instructor-cvs",
        data.cv_path,
        3600
      );
      cvSignedUrl = signed?.signedUrl ?? null;
    }

    return { ...data, cv_signed_url: cvSignedUrl };
  }

  // Admin: atomically approves or rejects an instructor application.
  async review(
    supabase: SupabaseClient,
    id: string,
    decision: "approved" | "rejected",
    note?: string | null
  ) {
    const { data, error } = await instructorApplicationRepository.reviewViaRpc(supabase, id, decision, note);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not review instructor application");
    }

    const updated = data as { user_id: string; status: string };
    await triggerEmailHook({
      type: decision === "approved" ? "instructor_approved" : "instructor_rejected",
      recipientUserId: updated.user_id,
      subject:
        decision === "approved"
          ? "Your LearnFlow instructor application was approved"
          : "Update on your LearnFlow instructor application",
    });

    return data;
  }
}

export const instructorApplicationService = new InstructorApplicationService();
