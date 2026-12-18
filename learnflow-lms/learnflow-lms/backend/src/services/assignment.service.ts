import type { SupabaseClient } from "@supabase/supabase-js";
import { assignmentRepository } from "../repositories/assignment.repository";
import { fileRepository } from "../repositories/file.repository";
import { badRequest, mapSupabaseError, notFound } from "../utils/errors";
import { triggerEmailHook } from "../utils/notifications";
import { buildPaginationMeta } from "../utils/pagination";

export class AssignmentService {
  // Lists assignments visible to the active user with pagination and latest student submission status.
  async listMyAssignments(
    supabase: SupabaseClient,
    userId: string,
    role: string,
    params: { page: number; pageSize: number; q?: string; courseId?: string }
  ) {
    const { data, count, error } = await assignmentRepository.listVisible(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load assignments");
    }

    const items = data ?? [];
    let latestByAssignment = new Map<
      string,
      { id: string; score: number | null; submitted_at: string; graded_at: string | null }
    >();

    if (role === "student" && items.length > 0) {
      const ids = items.map((a: { id: string }) => a.id);
      const { data: subs } = await assignmentRepository.listMySubmissions(supabase, userId, ids);
      latestByAssignment = new Map(
        (subs ?? []).map((s) => [
          s.assignment_id,
          { id: s.id, score: s.score, submitted_at: s.submitted_at, graded_at: s.graded_at },
        ])
      );
    }

    const enriched = items.map((a: Record<string, unknown>) => ({
      ...a,
      my_submission: latestByAssignment.get(String(a.id)) ?? null,
    }));

    return {
      data: enriched,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Instructor: lists assignments in a course with submission counts and pagination.
  async listCourseAssignments(
    supabase: SupabaseClient,
    courseId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const [courseRes, listRes] = await Promise.all([
      assignmentRepository.findCourseSummary(supabase, courseId),
      assignmentRepository.listByCourse(supabase, courseId, params),
    ]);

    if (courseRes.error || !courseRes.data) {
      throw notFound("Course not found");
    }
    if (listRes.error) {
      throw mapSupabaseError(listRes.error, "Could not load course assignments");
    }

    const items = (listRes.data ?? []).map((row: Record<string, unknown>) => {
      const subArr = row.submissions as Array<{ count: number }> | undefined;
      return {
        ...row,
        submission_count: subArr?.[0]?.count ?? 0,
      };
    });

    return {
      course: courseRes.data,
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, listRes.count ?? items.length),
    };
  }

  // Returns assignment details plus the student's own submissions (with signed URLs) when applicable.
  async getAssignmentDetail(
    supabase: SupabaseClient,
    assignmentId: string,
    viewerId: string,
    role: string
  ) {
    const { data: assignment, error } = await assignmentRepository.findById(supabase, assignmentId);
    if (error || !assignment) {
      throw notFound("Assignment not found");
    }

    let mySubmissions: Array<Record<string, unknown>> = [];
    if (role === "student") {
      const { data: subs } = await assignmentRepository.listMySubmissionsForAssignment(
        supabase,
        viewerId,
        assignmentId
      );
      mySubmissions = await Promise.all(
        (subs ?? []).map(async (s) => {
          let url: string | null = null;
          if (s.file_path) {
            const { data: signed } = await fileRepository.createSignedDownloadUrl(
              supabase,
              "submissions",
              s.file_path,
              3600
            );
            url = signed?.signedUrl ?? null;
          }
          return { ...s, url };
        })
      );
    }

    return {
      ...assignment,
      my_submissions: mySubmissions,
    };
  }

  // Instructor: creates an assignment.
  async createAssignment(
    supabase: SupabaseClient,
    payload: {
      course_id: string;
      title: string;
      instructions?: string | null;
      due_at: string;
      max_score: number;
      allow_resubmit: boolean;
    }
  ) {
    const dueIso = new Date(payload.due_at).toISOString();
    const { data, error } = await assignmentRepository.create(supabase, {
      ...payload,
      due_at: dueIso,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create assignment");
    }
    return data;
  }

  // Instructor: updates an assignment.
  async updateAssignment(supabase: SupabaseClient, assignmentId: string, payload: Record<string, unknown>) {
    const nextPayload = { ...payload };
    if (typeof nextPayload.due_at === "string") {
      nextPayload.due_at = new Date(nextPayload.due_at).toISOString();
    }
    const { data, error } = await assignmentRepository.update(supabase, assignmentId, nextPayload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update assignment");
    }
    return data;
  }

  // Instructor: deletes an assignment.
  async deleteAssignment(supabase: SupabaseClient, assignmentId: string) {
    const { error } = await assignmentRepository.deleteById(supabase, assignmentId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete assignment");
    }
  }

  // Student: submits an assignment (text answer and/or signed storage file_path).
  async submitAssignment(
    supabase: SupabaseClient,
    studentId: string,
    assignmentId: string,
    payload: { text_answer?: string | null; file_path?: string | null }
  ) {
    if (!payload.text_answer && !payload.file_path) {
      throw badRequest("Provide a text answer or attach a file");
    }
    if (payload.file_path && !payload.file_path.startsWith(`${assignmentId}/${studentId}/`)) {
      throw badRequest("Invalid submission file path");
    }

    const { data, error } = await assignmentRepository.createSubmission(supabase, {
      assignment_id: assignmentId,
      student_id: studentId,
      text_answer: payload.text_answer ?? null,
      file_path: payload.file_path ?? null,
    });

    if (error || !data) {
      throw mapSupabaseError(error, "You cannot submit this assignment (already submitted or not enrolled)");
    }
    return data;
  }

  // Instructor: lists paginated submissions for an assignment with signed download URLs.
  async listSubmissions(
    supabase: SupabaseClient,
    assignmentId: string,
    params: { page: number; pageSize: number }
  ) {
    const { data, count, error } = await assignmentRepository.listSubmissionsForAssignment(
      supabase,
      assignmentId,
      params
    );
    if (error) {
      throw mapSupabaseError(error, "Could not load submissions");
    }

    const items = await Promise.all(
      (data ?? []).map(async (s: Record<string, unknown>) => {
        let url: string | null = null;
        if (typeof s.file_path === "string" && s.file_path.length > 0) {
          const { data: signed } = await fileRepository.createSignedDownloadUrl(
            supabase,
            "submissions",
            s.file_path,
            3600
          );
          url = signed?.signedUrl ?? null;
        }
        return { ...s, url };
      })
    );

    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Instructor: grades a submission with max_score validation.
  async gradeSubmission(
    supabase: SupabaseClient,
    submissionId: string,
    payload: { score: number; feedback?: string | null }
  ) {
    const { data: existing, error: subErr } = await assignmentRepository.findSubmissionWithAssignment(
      supabase,
      submissionId
    );
    if (subErr || !existing) {
      throw notFound("Submission not found");
    }

    const assignmentMeta = existing.assignments as unknown as { id: string; title: string; max_score?: number | null } | null;
    const maxScore = assignmentMeta?.max_score ?? 100;
    if (payload.score > maxScore) {
      throw badRequest(`Score cannot exceed assignment maximum (${maxScore})`);
    }

    const { data, error } = await assignmentRepository.gradeSubmission(supabase, submissionId, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not save grade");
    }

    await triggerEmailHook({
      type: "submission_graded",
      recipientUserId: existing.student_id,
      subject: `Your work for ${assignmentMeta?.title ?? "assignment"} was graded`,
    });

    return data;
  }

  // Student: returns full grades & lesson progress summary across enrolled courses.
  async getMyGrades(supabase: SupabaseClient, studentId: string) {
    const [coursesRes, progressRes, assignmentsRes, submissionsRes] = await Promise.all([
      assignmentRepository.listStudentCoursesWithLessons(supabase, studentId),
      assignmentRepository.listStudentCompletedLessons(supabase, studentId),
      assignmentRepository.listAllVisibleAssignments(supabase),
      assignmentRepository.listMySubmissions(supabase, studentId),
    ]);

    if (coursesRes.error) throw mapSupabaseError(coursesRes.error, "Could not load enrolled courses");

    const completedSet = new Set((progressRes.data ?? []).map((p) => p.lesson_id));
    const latestSubMap = new Map((submissionsRes.data ?? []).map((s) => [s.assignment_id, s]));

    const assignments = (assignmentsRes.data ?? []).map((a) => {
      const sub = latestSubMap.get(a.id) ?? null;
      return {
        id: a.id,
        course_id: a.course_id,
        course_title: (a.courses as unknown as { title?: string } | null)?.title ?? "Course",
        title: a.title,
        due_at: a.due_at,
        max_score: a.max_score ?? 100,
        submission: sub,
      };
    });

    const courses = (coursesRes.data ?? []).map((enr) => {
      const c = enr.courses as unknown as {
        id: string;
        title: string;
        category: string | null;
        course_modules?: Array<{ lessons?: Array<{ id: string }> }>;
      } | null;

      const lessonIds = (c?.course_modules ?? []).flatMap((m) => (m.lessons ?? []).map((l) => l.id));
      const completedLessons = lessonIds.filter((id) => completedSet.has(id)).length;
      const courseAssignments = assignments.filter((a) => a.course_id === c?.id);
      let earned = 0;
      let possible = 0;
      for (const a of courseAssignments) {
        if (a.submission && a.submission.score !== null) {
          earned += Number(a.submission.score);
          possible += Number(a.max_score);
        }
      }

      return {
        course_id: c?.id ?? enr.course_id,
        title: c?.title ?? "Course",
        category: c?.category ?? null,
        enrollment_status: enr.status,
        completed_lessons: completedLessons,
        total_lessons: lessonIds.length,
        average_percent: possible > 0 ? Math.round((earned / possible) * 1000) / 10 : null,
        assignments: courseAssignments,
      };
    });

    return { courses };
  }
}

export const assignmentService = new AssignmentService();
