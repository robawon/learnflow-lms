import type { SupabaseClient } from "@supabase/supabase-js";
import { enrollmentRepository } from "../repositories/enrollment.repository";
import { badRequest, forbidden, mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class EnrollmentService {
  // Enrolls the authenticated student in a published course (open -> active, approval -> pending).
  async enrollStudent(supabase: SupabaseClient, studentId: string, courseId: string) {
    const { data: course, error: courseErr } = await enrollmentRepository.findCourseForEnrollment(
      supabase,
      courseId
    );
    if (courseErr || !course) {
      throw notFound("Course not found");
    }
    if (course.status !== "published") {
      throw badRequest("This course is not open for enrollment");
    }
    if (course.enrollment === "restricted") {
      throw forbidden("Enrollment in this course is restricted. Ask the instructor.", "ENROLLMENT_RESTRICTED");
    }

    const status = course.enrollment === "open" ? "active" : "pending";
    const { data, error } = await enrollmentRepository.create(supabase, studentId, courseId, status);
    if (error || !data) {
      const msg = (error?.message ?? "").toLowerCase();
      if (error?.code === "42501" || msg.includes("row-level security")) {
        throw forbidden(
          "Could not enroll because your Supabase RLS policy rejected the insert. Run supabase/15_fix_enrollment_and_course_content_rls.sql once in Supabase SQL Editor and retry.",
          "ENROLLMENTS_RLS_BLOCKED"
        );
      }
      throw mapSupabaseError(error, "Could not enroll in course");
    }
    return data;
  }

  // Withdraws the authenticated student from a course.
  async withdrawStudent(supabase: SupabaseClient, studentId: string, courseId: string) {
    const { error } = await enrollmentRepository.withdraw(supabase, studentId, courseId);
    if (error) {
      throw mapSupabaseError(error, "Could not withdraw from course");
    }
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
