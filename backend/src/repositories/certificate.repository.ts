import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class CertificateRepository {
  // Lists certificates earned by a student with pagination.
  async listByStudent(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    return supabase
      .from("certificates")
      .select("*, profiles(id, full_name), courses(id, title, category, profiles(full_name))", { count: "exact" })
      .eq("student_id", studentId)
      .order("issued_at", { ascending: false })
      .range(from, to);
  }

  // Finds a single certificate with student, course, and instructor names.
  async findById(supabase: SupabaseClient, certificateId: string) {
    return supabase
      .from("certificates")
      .select("*, profiles(id, full_name), courses(id, title, category, profiles(full_name))")
      .eq("id", certificateId)
      .single();
  }

  // Calls atomic RPC to check completion eligibility and issue a course certificate.
  async issueForCourse(supabase: SupabaseClient, courseId: string) {
    return supabase.rpc("issue_course_certificate", { p_course_id: courseId });
  }

  // Calls public RPC to verify a certificate code without exposing private tables.
  async verifyByCode(supabase: SupabaseClient, code: string) {
    return supabase.rpc("verify_certificate", { p_code: code });
  }
}

export const certificateRepository = new CertificateRepository();
