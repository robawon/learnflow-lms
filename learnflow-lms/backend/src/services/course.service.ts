import type { SupabaseClient } from "@supabase/supabase-js";
import { courseRepository } from "../repositories/course.repository";
import { fileRepository } from "../repositories/file.repository";
import { enrollmentRepository } from "../repositories/enrollment.repository";
import { AppError, mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class CourseService {
  // Lists published courses with search, category, sort, and pagination.
  async listPublished(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string; category?: string; sort?: "newest" | "oldest" | "title" }
  ) {
    const { data, count, error } = await courseRepository.listPublished(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not list courses");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Lists courses owned by the authenticated instructor.
  async listMyInstructorCourses(
    supabase: SupabaseClient,
    instructorId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { data, count, error } = await courseRepository.listByInstructor(supabase, instructorId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load your courses");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Returns course details with sorted modules/lessons, signed material URLs, and optional viewer enrollment status.
  async getCourseDetail(supabase: SupabaseClient, courseId: string, viewerId?: string) {
    const { data, error } = await courseRepository.findByIdWithContent(supabase, courseId);
    if (error || !data) {
      throw notFound("Course not found");
    }

    const modules = [...(data.course_modules ?? [])].sort(
      (a: { position: number }, b: { position: number }) => a.position - b.position
    );
    modules.forEach((m: { lessons?: Array<{ position: number }> }) => {
      if (m.lessons) {
        m.lessons.sort((a, b) => a.position - b.position);
      }
    });

    const materials = await Promise.all(
      (data.materials ?? []).map(async (m: { file_path: string }) => {
        const { data: signed } = await fileRepository.createSignedDownloadUrl(
          supabase,
          "course-materials",
          m.file_path,
          3600
        );
        return { ...m, url: signed?.signedUrl ?? null };
      })
    );

    let viewerEnrollment: { id: string; status: string } | null = null;
    let completedLessonIds: string[] = [];
    if (viewerId) {
      const lessonIds = modules.flatMap((m: { lessons?: Array<{ id: string }> }) =>
        (m.lessons ?? []).map((l) => l.id)
      );
      const [enrRes, progressRes] = await Promise.all([
        enrollmentRepository.findStudentEnrollment(supabase, viewerId, courseId),
        courseRepository.findCompletedLessonIds(supabase, viewerId, lessonIds),
      ]);
      viewerEnrollment = enrRes.data ? { id: enrRes.data.id, status: enrRes.data.status } : null;
      completedLessonIds = (progressRes.data ?? []).map((p) => p.lesson_id);
    }

    return {
      ...data,
      course_modules: modules,
      materials,
      viewer_enrollment: viewerEnrollment,
      completed_lesson_ids: completedLessonIds,
    };
  }

  // Creates a new draft course owned by the verified instructor token.
  async createCourse(supabase: SupabaseClient, instructorId: string, payload: Record<string, unknown>) {
    const { data, error } = await courseRepository.create(supabase, instructorId, payload);
    if (error || !data) {
      const msg = (error?.message ?? "").toLowerCase();
      if (error?.code === "42501" || msg.includes("row-level security")) {
        throw new AppError(
          403,
          "COURSES_RLS_BLOCKED",
          "Could not create course because your Supabase database RLS policy rejected the insert. Run supabase/14_fix_everything_and_seed_cs_courses.sql once in Supabase SQL Editor and retry."
        );
      }
      throw mapSupabaseError(error, "Could not create course");
    }
    return data;
  }

  // Updates course details.
  async updateCourse(supabase: SupabaseClient, courseId: string, payload: Record<string, unknown>) {
    const { data, error } = await courseRepository.update(supabase, courseId, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update course");
    }
    return data;
  }

  // Updates course publication status.
  async updateCourseStatus(
    supabase: SupabaseClient,
    courseId: string,
    status: "draft" | "published" | "archived"
  ) {
    const { data, error } = await courseRepository.updateStatus(supabase, courseId, status);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not change course status");
    }
    return data;
  }

  // Deletes a course and removes any associated material objects from storage.
  async deleteCourse(supabase: SupabaseClient, courseId: string) {
    const { data: materials } = await courseRepository.listMaterials(supabase, courseId);
    const paths = (materials ?? []).map((m: { file_path: string }) => m.file_path).filter(Boolean);
    if (paths.length > 0) {
      await fileRepository.removeObjects(supabase, "course-materials", paths);
    }
    const { error } = await courseRepository.deleteById(supabase, courseId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete course");
    }
  }

  // Adds a module at the end of a course.
  async addModule(supabase: SupabaseClient, courseId: string, title: string, position?: number) {
    const { count } = await courseRepository.countModules(supabase, courseId);
    const { data, error } = await courseRepository.createModule(
      supabase,
      courseId,
      title,
      position ?? count ?? 0
    );
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create module");
    }
    return data;
  }

  // Updates a module's title or position.
  async updateModule(
    supabase: SupabaseClient,
    moduleId: string,
    payload: { title?: string; position?: number }
  ) {
    const { data, error } = await courseRepository.updateModule(supabase, moduleId, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update module");
    }
    return data;
  }

  // Deletes a module.
  async deleteModule(supabase: SupabaseClient, moduleId: string) {
    const { error } = await courseRepository.deleteModule(supabase, moduleId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete module");
    }
  }

  // Adds a lesson at the end of a module.
  async addLesson(
    supabase: SupabaseClient,
    moduleId: string,
    payload: { title: string; content?: string | null; position?: number; required?: boolean }
  ) {
    const { count } = await courseRepository.countLessons(supabase, moduleId);
    const { data, error } = await courseRepository.createLesson(supabase, moduleId, {
      ...payload,
      position: payload.position ?? count ?? 0,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create lesson");
    }
    return data;
  }

  // Updates a lesson's title, content, position, or required flag.
  async updateLesson(
    supabase: SupabaseClient,
    lessonId: string,
    payload: { title?: string; content?: string | null; position?: number; required?: boolean }
  ) {
    const { data, error } = await courseRepository.updateLesson(supabase, lessonId, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update lesson");
    }
    return data;
  }

  // Deletes a lesson.
  async deleteLesson(supabase: SupabaseClient, lessonId: string) {
    const { error } = await courseRepository.deleteLesson(supabase, lessonId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete lesson");
    }
  }

  // Instructor/Admin: returns aggregated course gradebook across enrolled students, lessons, and assignments.
  async getCourseGradebook(supabase: SupabaseClient, courseId: string) {
    const { data: course, error: courseErr } = await courseRepository.findByIdWithContent(supabase, courseId);
    if (courseErr || !course) {
      throw notFound("Course not found");
    }

    const lessonIds = (course.course_modules ?? []).flatMap((m: { lessons?: Array<{ id: string }> }) =>
      (m.lessons ?? []).map((l) => l.id)
    );

    const [studentsRes, progressRes, assignmentsRes] = await Promise.all([
      courseRepository.listActiveStudents(supabase, courseId),
      courseRepository.listLessonProgressForLessons(supabase, lessonIds),
      courseRepository.listAssignmentsForGradebook(supabase, courseId),
    ]);

    if (studentsRes.error) throw mapSupabaseError(studentsRes.error, "Could not load enrolled students");
    if (assignmentsRes.error) throw mapSupabaseError(assignmentsRes.error, "Could not load course assignments");

    const assignments = assignmentsRes.data ?? [];
    const assignmentIds = assignments.map((a) => a.id);
    const submissionsRes = await courseRepository.listSubmissionsForAssignments(supabase, assignmentIds);
    if (submissionsRes.error) throw mapSupabaseError(submissionsRes.error, "Could not load submissions");

    const completedCountByStudent = new Map<string, number>();
    for (const row of progressRes.data ?? []) {
      completedCountByStudent.set(row.student_id, (completedCountByStudent.get(row.student_id) ?? 0) + 1);
    }

    // Group latest submission per (student_id, assignment_id)
    const submissionMap = new Map<
      string,
      Map<string, { id: string; score: number | null; submitted_at: string; graded_at: string | null }>
    >();
    for (const sub of submissionsRes.data ?? []) {
      let byAssignment = submissionMap.get(sub.student_id);
      if (!byAssignment) {
        byAssignment = new Map();
        submissionMap.set(sub.student_id, byAssignment);
      }
      byAssignment.set(sub.assignment_id, {
        id: sub.id,
        score: sub.score,
        submitted_at: sub.submitted_at,
        graded_at: sub.graded_at,
      });
    }

    const students = (studentsRes.data ?? []).map((enr) => {
      const profile = enr.profiles as unknown as {
        id: string;
        full_name: string;
        email: string | null;
        user_code?: string | null;
        study_year?: string | null;
        section?: string | null;
      } | null;
      const byAssignment = submissionMap.get(enr.student_id) ?? new Map();
      const submissionsObj: Record<
        string,
        { id: string; score: number | null; submitted_at: string; graded_at: string | null }
      > = {};
      let earnedPoints = 0;
      let gradedPossiblePoints = 0;
      let submittedCount = 0;

      for (const a of assignments) {
        const sub = byAssignment.get(a.id);
        if (sub) {
          submissionsObj[a.id] = sub;
          submittedCount += 1;
          if (sub.score !== null) {
            earnedPoints += Number(sub.score);
            gradedPossiblePoints += Number(a.max_score ?? 100);
          }
        }
      }

      return {
        student_id: enr.student_id,
        full_name: profile?.full_name ?? "Student",
        email: profile?.email ?? null,
        user_code: profile?.user_code ?? null,
        study_year: profile?.study_year ?? null,
        section: profile?.section ?? null,
        enrollment_status: enr.status,
        completed_lessons: completedCountByStudent.get(enr.student_id) ?? 0,
        total_lessons: lessonIds.length,
        submitted_count: submittedCount,
        average_percent:
          gradedPossiblePoints > 0 ? Math.round((earnedPoints / gradedPossiblePoints) * 1000) / 10 : null,
        submissions: submissionsObj,
      };
    });

    return {
      course: {
        id: course.id,
        title: course.title,
        status: course.status,
      },
      total_lessons: lessonIds.length,
      assignments,
      students,
    };
  }

  // Lists course materials with signed URLs.
  async listMaterials(supabase: SupabaseClient, courseId: string) {
    const { data, error } = await courseRepository.listMaterials(supabase, courseId);
    if (error) {
      throw mapSupabaseError(error, "Could not list materials");
    }
    return Promise.all(
      (data ?? []).map(async (m: { file_path: string }) => {
        const { data: signed } = await fileRepository.createSignedDownloadUrl(
          supabase,
          "course-materials",
          m.file_path,
          3600
        );
        return { ...m, url: signed?.signedUrl ?? null };
      })
    );
  }

  // Records a course material after signed upload.
  async createMaterial(
    supabase: SupabaseClient,
    courseId: string,
    payload: { module_id?: string | null; title: string; file_path: string; file_type?: string | null }
  ) {
    const { data, error } = await courseRepository.createMaterial(supabase, courseId, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not save material");
    }
    return data;
  }

  // Deletes a course material and its stored file.
  async deleteMaterial(supabase: SupabaseClient, materialId: string) {
    const { data: mat } = await courseRepository.findMaterialById(supabase, materialId);
    if (mat?.file_path) {
      await fileRepository.removeObjects(supabase, "course-materials", [mat.file_path]);
    }
    const { error } = await courseRepository.deleteMaterial(supabase, materialId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete material");
    }
  }
}

export const courseService = new CourseService();
