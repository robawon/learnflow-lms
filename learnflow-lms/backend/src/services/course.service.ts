import type { SupabaseClient } from "@supabase/supabase-js";
import { courseRepository } from "../repositories/course.repository";
import { fileRepository } from "../repositories/file.repository";
import { enrollmentRepository } from "../repositories/enrollment.repository";
import { mapSupabaseError, notFound } from "../utils/errors";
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
    if (viewerId) {
      const { data: enr } = await enrollmentRepository.findStudentEnrollment(supabase, viewerId, courseId);
      viewerEnrollment = enr ? { id: enr.id, status: enr.status } : null;
    }

    return {
      ...data,
      course_modules: modules,
      materials,
      viewer_enrollment: viewerEnrollment,
    };
  }

  // Creates a new draft course owned by the verified instructor token.
  async createCourse(supabase: SupabaseClient, instructorId: string, payload: Record<string, unknown>) {
    const { data, error } = await courseRepository.create(supabase, instructorId, payload);
    if (error || !data) {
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

  // Deletes a lesson.
  async deleteLesson(supabase: SupabaseClient, lessonId: string) {
    const { error } = await courseRepository.deleteLesson(supabase, lessonId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete lesson");
    }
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
