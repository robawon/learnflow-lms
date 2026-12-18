import type { SupabaseClient } from "@supabase/supabase-js";
import { certificateRepository } from "../repositories/certificate.repository";
import { badRequest, mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class CertificateService {
  // Lists certificates earned by the authenticated student.
  async listMine(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number }
  ) {
    const { data, count, error } = await certificateRepository.listByStudent(supabase, studentId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load certificates");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Returns full detail for one certificate.
  async getDetail(supabase: SupabaseClient, certificateId: string) {
    const { data, error } = await certificateRepository.findById(supabase, certificateId);
    if (error || !data) {
      throw notFound("Certificate not found");
    }
    return data;
  }

  // Issues a verified certificate for a completed course via atomic RPC.
  async issueForCourse(supabase: SupabaseClient, courseId: string) {
    const { data, error } = await certificateRepository.issueForCourse(supabase, courseId);
    if (error || !data) {
      throw badRequest(error?.message ?? "Certificate requirements are not met yet");
    }
    return data;
  }

  // Verifies a certificate publicly by its unique code.
  async verifyCode(supabase: SupabaseClient, code: string) {
    const { data, error } = await certificateRepository.verifyByCode(supabase, code);
    if (error) {
      throw mapSupabaseError(error, "Could not verify certificate");
    }
    return data ?? { valid: false };
  }
}

export const certificateService = new CertificateService();
