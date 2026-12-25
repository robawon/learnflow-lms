import type { SupabaseClient } from "@supabase/supabase-js";
import { enrollmentRepository } from "../repositories/enrollment.repository";
import { forbidden, mapSupabaseError } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class EnrollmentService {
  // Self-enrollment is disabled in Phase 4; enrollments are managed by department heads and admins.
  async enrollStudent(_supabase: SupabaseClient, _studentId: string, _courseId: string) {
    throw forbidden(
      "Self-enrollment is disabled. Courses are assigned by your department head or administrator.",
      "SELF_ENROLLMENT_DISABLED"
    );
  }

  // Self-withdrawal is disabled in Phase 4; contact your department head or administrator.
  async withdrawStudent(_supabase: SupabaseClient, _studentId: string, _courseId: string) {
    throw forbidden(
      "Self-withdrawal is disabled. Contact your department head or administrator to change your enrollment.",
      "SELF_ENROLLMENT_DISABLED"
    );
  }

  // Lists the authenticated student's enrollments with pagination.
  async listMyEnrollments(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; status?: string }
  ) {
    const { data, count, error } = await enrollmentRepository.listByStudent(supabase, studentId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load enrollments");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Instructor: lists enrollments for a course with pagination.
  async listCourseEnrollments(
    supabase: SupabaseClient,
    courseId: string,
    params: { page: number; pageSize: number; status?: string }
  ) {
    const { data, count, error } = await enrollmentRepository.listByCourse(supabase, courseId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load course enrollments");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Instructor: updates an enrollment status (e.g., approves pending request).
  async updateEnrollmentStatus(
    supabase: SupabaseClient,
    enrollmentId: string,
    status: "active" | "pending"
  ) {
    const { data, error } = await enrollmentRepository.updateStatus(supabase, enrollmentId, status);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update enrollment status");
    }
    return data;
  }

  // Instructor: removes an enrollment.
  async removeEnrollment(supabase: SupabaseClient, enrollmentId: string) {
    const { error } = await enrollmentRepository.deleteById(supabase, enrollmentId);
    if (error) {
      throw mapSupabaseError(error, "Could not remove enrollment");
    }
  }

  // Student: marks a lesson complete.
  async markLessonComplete(supabase: SupabaseClient, studentId: string, lessonId: string) {
    const { data, error } = await enrollmentRepository.markLessonComplete(supabase, studentId, lessonId);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not mark lesson complete");
    }
    return data;
  }

  // Student: unmarks a lesson complete.
  async unmarkLessonComplete(supabase: SupabaseClient, studentId: string, lessonId: string) {
    const { error } = await enrollmentRepository.unmarkLessonComplete(supabase, studentId, lessonId);
    if (error) {
      throw mapSupabaseError(error, "Could not unmark lesson");
    }
  }
}

export const enrollmentService = new EnrollmentService();
