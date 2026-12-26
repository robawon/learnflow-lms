import type { SupabaseClient } from "@supabase/supabase-js";
import { fileRepository } from "../repositories/file.repository";
import { plannerRepository } from "../repositories/planner.repository";
import { badRequest, forbidden, mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export type CourseKind = "theory" | "problem_solving" | "programming" | "writing";
export type AssessmentKind = "none" | "quiz" | "assignment" | "midterm" | "final";

export interface StudyMethodRecord {
  id: number;
  slug: string;
  name: string;
  description: string;
  best_for: string;
  steps: string[];
  min_minutes: number | null;
}

export interface StudyMethodRuleRecord {
  id: number;
  method_id: number;
  course_kind: CourseKind | null;
  assessment: AssessmentKind | null;
  max_days_left: number | null;
  min_days_left: number | null;
  max_confidence: number | null;
  max_last_score: number | null;
  min_session_min: number | null;
  weight: number;
  reason: string;
}

export interface SuggesterInput {
  courseKind: CourseKind;
  assessment: AssessmentKind;
  daysLeft: number | null;
  confidence: number | null;
  lastQuizScore: number | null;
  sessionMinutes: number;
}

export interface MethodSuggestion {
  method: StudyMethodRecord;
  score: number;
  reasons: string[];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Returns whole days between two timestamps (non-negative).
function daysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 86400000));
}

// Checks whether every defined condition on a study_method_rules row matches the input.
export function ruleMatches(rule: StudyMethodRuleRecord, input: SuggesterInput): boolean {
  if (rule.course_kind !== null && rule.course_kind !== input.courseKind) return false;
  if (rule.assessment !== null && rule.assessment !== input.assessment) return false;
  if (rule.max_days_left !== null && (input.daysLeft === null || input.daysLeft > rule.max_days_left)) return false;
  if (rule.min_days_left !== null && (input.daysLeft === null || input.daysLeft < rule.min_days_left)) return false;
  if (rule.max_confidence !== null && (input.confidence === null || input.confidence > rule.max_confidence)) return false;
  if (rule.max_last_score !== null && (input.lastQuizScore === null || input.lastQuizScore > rule.max_last_score)) return false;
  if (rule.min_session_min !== null && input.sessionMinutes < rule.min_session_min) return false;
  return true;
}

// Scores and ranks study methods against database rules; falls back to active-recall if none match.
export function scoreAndRankMethods(
  input: SuggesterInput,
  rules: StudyMethodRuleRecord[],
  methods: StudyMethodRecord[],
  top = 3
): MethodSuggestion[] {
  const byId = new Map(methods.map((m) => [m.id, m]));
  const scores = new Map<number, MethodSuggestion>();

  for (const rule of rules) {
    if (!ruleMatches(rule, input)) continue;
    const method = byId.get(rule.method_id);
    if (!method) continue;
    if (method.min_minutes !== null && method.min_minutes > input.sessionMinutes) continue;

    const entry = scores.get(method.id) ?? { method, score: 0, reasons: [] };
    entry.score += rule.weight;
    entry.reasons.push(rule.reason);
    scores.set(method.id, entry);
  }

  const ranked = [...scores.values()].sort((a, b) => b.score - a.score).slice(0, top);
  if (ranked.length > 0) return ranked;

  const fallback = methods.find((m) => m.slug === "active-recall") ?? methods[0];
  return fallback
    ? [{ method: fallback, score: 0, reasons: ["No specific rule matched, so here is a reliable general method."] }]
    : [];
}

export class PlannerService {
  // Lists all study methods with pagination and filtering.
  async listMethods(
    supabase: SupabaseClient,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { data, count, error } = await plannerRepository.listMethods(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load study methods");
    }
        // Adds the average rating to each method. If the rating function is missing, ratings stay empty.
    const { data: ratings } = await plannerRepository.methodRatingSummary(supabase);
        type RatingRow = { method_id: number; avg_rating: number; rating_count: number };
    const byMethod = new Map<number, RatingRow>();
    for (const r of (ratings ?? []) as RatingRow[]) {
      byMethod.set(r.method_id, r);
    }
    const items = (data ?? []).map((m: { id: number }) => ({
      ...m,
      avg_rating: byMethod.get(m.id)?.avg_rating ?? null,
      rating_count: Number(byMethod.get(m.id)?.rating_count ?? 0),
    }));
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Runs the database rule engine to rank study methods for the given situation.
  async suggest(
    supabase: SupabaseClient,
    payload: {
      courseKind: CourseKind;
      assessment: AssessmentKind;
      daysLeft?: number | null;
      confidence?: number | null;
      lastQuizScore?: number | null;
      sessionMinutes: number;
      top?: number;
    }
  ): Promise<MethodSuggestion[]> {
    const { methods, rules } = await plannerRepository.listMethodsAndRules(supabase);
    if (methods.error || rules.error) {
      throw mapSupabaseError(methods.error ?? rules.error, "Could not load study methods and rules");
    }

    return scoreAndRankMethods(
      {
        courseKind: payload.courseKind,
        assessment: payload.assessment,
        daysLeft: payload.daysLeft ?? null,
        confidence: payload.confidence ?? null,
        lastQuizScore: payload.lastQuizScore ?? null,
        sessionMinutes: payload.sessionMinutes,
      },
      (rules.data ?? []) as StudyMethodRuleRecord[],
      (methods.data ?? []) as StudyMethodRecord[],
      payload.top ?? 3
    );
  }

  // Lists the current student's study sessions with pagination and optional status/course/search filters.
  async listMySessions(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; q?: string; status?: string; courseId?: string }
  ) {
    const { data, count, error } = await plannerRepository.listMySessions(supabase, studentId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load study sessions");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Plans a new study session, resolving assignment/course target and auto-suggesting a method if needed.
  async createSession(
    supabase: SupabaseClient,
    studentId: string,
    payload: {
      target?: string;
      title: string;
      course_id?: string | null;
      assignment_id?: string | null;
      method_id?: "auto" | number | null;
      method_reason?: string | null;
      confidence?: number | null;
      planned_start: string;
      planned_minutes: number;
    }
  ) {
    const plannedStartDate = new Date(payload.planned_start);
    if (Number.isNaN(plannedStartDate.getTime())) {
      throw badRequest("Invalid planned_start timestamp");
    }

    let courseId: string | null = payload.course_id ?? null;
    let assignmentId: string | null = payload.assignment_id ?? null;
    let dueAt: string | null = null;

    if (payload.target) {
      if (payload.target.startsWith("a:")) {
        assignmentId = payload.target.slice(2);
      } else if (payload.target.startsWith("c:")) {
        courseId = payload.target.slice(2);
      } else {
        throw badRequest("Invalid target format; expected a:<id> or c:<id>");
      }
    }

    if (assignmentId) {
      if (!UUID_REGEX.test(assignmentId)) {
        throw badRequest("Invalid assignment ID");
      }
      const { data: assignment, error: aErr } = await plannerRepository.findAssignmentTarget(
        supabase,
        assignmentId
      );
      if (aErr || !assignment) {
        throw notFound("Assignment not found");
      }
      courseId = assignment.course_id;
      dueAt = assignment.due_at;
    }

    let courseKind: CourseKind = "theory";
    if (courseId) {
      if (!UUID_REGEX.test(courseId)) {
        throw badRequest("Invalid course ID");
      }
      const { data: course, error: cErr } = await plannerRepository.findCourseKind(supabase, courseId);
      if (cErr || !course) {
        throw notFound("Course not found");
      }
      courseKind = course.kind as CourseKind;
    }

    let resolvedMethodId: number | null = null;
    let resolvedReason: string | null = payload.method_reason ?? null;

    if (payload.method_id === undefined || payload.method_id === "auto" || payload.method_id === null) {
      const suggestions = await this.suggest(supabase, {
        courseKind,
        assessment: assignmentId ? "assignment" : "none",
        daysLeft: dueAt ? daysBetween(plannedStartDate, new Date(dueAt)) : null,
        confidence: payload.confidence ?? 3,
        lastQuizScore: null,
        sessionMinutes: payload.planned_minutes,
        top: 1,
      });
      const best = suggestions[0];
      if (best) {
        resolvedMethodId = best.method.id;
        resolvedReason = resolvedReason ?? best.reasons.join(" ");
      }
    } else {
      resolvedMethodId = payload.method_id;
      resolvedReason = resolvedReason ?? "Method chosen by you.";
    }

    const { data, error } = await plannerRepository.createSession(supabase, {
      student_id: studentId,
      course_id: courseId,
      assignment_id: assignmentId,
      method_id: resolvedMethodId,
      method_reason: resolvedReason,
      title: payload.title,
      planned_start: plannedStartDate.toISOString(),
      planned_minutes: payload.planned_minutes,
      status: "planned",
    });

    if (error || !data) {
      throw mapSupabaseError(error, "Could not create study session");
    }

    return data;
  }

  // Returns session detail with signed URLs for attached materials and attachable course materials.
  async getSessionDetail(supabase: SupabaseClient, sessionId: string) {
    const { data: session, error } = await plannerRepository.findSessionById(supabase, sessionId);
    if (error || !session) {
      throw notFound("Study session not found");
    }

    const [attachmentsRes, courseMaterialsRes] = await Promise.all([
      plannerRepository.listSessionAttachments(supabase, sessionId),
      session.course_id
        ? plannerRepository.listCourseMaterials(supabase, session.course_id)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (attachmentsRes.error) {
      throw mapSupabaseError(attachmentsRes.error, "Could not load session materials");
    }

    const rawAttachments = (attachmentsRes.data ?? []) as unknown as Array<{
      id: string;
      material_id: string | null;
      personal_material_id: string | null;
      materials: { id: string; title: string; file_path: string; file_type: string | null } | null;
      personal_materials: { id: string; title: string; file_path: string; file_type: string | null } | null;
    }>;

    const attachments = await Promise.all(
      rawAttachments.map(async (row) => {
        const file = row.materials ?? row.personal_materials;
        const bucket = row.materials ? "course-materials" : "personal-materials";
        let url: string | null = null;
        if (file?.file_path) {
          const { data: signed } = await fileRepository.createSignedDownloadUrl(
            supabase,
            bucket,
            file.file_path,
            3600
          );
          url = signed?.signedUrl ?? null;
        }
        return {
          id: row.id,
          material_id: row.material_id,
          personal_material_id: row.personal_material_id,
          title: file?.title ?? "File",
          kind: row.materials ? "Course material" : "My upload",
          file_type: file?.file_type ?? null,
          file_path: file?.file_path ?? "",
          url,
        };
      })
    );

    const attachedMaterialIds = new Set(
      rawAttachments.map((a) => a.material_id).filter((id): id is string => Boolean(id))
    );
    const availableCourseMaterials = (courseMaterialsRes.data ?? []).filter(
      (m) => !attachedMaterialIds.has(m.id)
    );

    return {
      ...session,
      attachments,
      available_course_materials: availableCourseMaterials,
    };
  }

  // Finishes a study session and optionally records a 1-5 rating in method_feedback.
  async finishSession(
    supabase: SupabaseClient,
    studentId: string,
    sessionId: string,
    payload: {
      actual_minutes: number;
      outcome: "completed" | "partial";
      notes?: string | null;
      rating?: number | null;
    }
  ) {
    const { data: session, error } = await plannerRepository.updateSession(supabase, sessionId, {
      status: payload.outcome,
      actual_minutes: payload.actual_minutes,
      notes: payload.notes ?? null,
    });
    if (error || !session) {
      throw mapSupabaseError(error, "Could not update study session");
    }

    if (session.method_id && payload.rating && payload.rating >= 1 && payload.rating <= 5) {
      const { error: fbErr } = await plannerRepository.upsertMethodFeedback(supabase, {
        session_id: sessionId,
        student_id: studentId,
        method_id: session.method_id,
        rating: payload.rating,
      });
      if (fbErr) {
        throw mapSupabaseError(fbErr, "Could not save method rating");
      }
    }

    return session;
  }

  // Reschedules a missed or planned session by creating a linked replacement session and copying attachments.
  async rescheduleSession(
    supabase: SupabaseClient,
    studentId: string,
    sessionId: string,
    plannedStartRaw: string
  ) {
    const nextDate = new Date(plannedStartRaw);
    if (Number.isNaN(nextDate.getTime())) {
      throw badRequest("Invalid planned_start timestamp");
    }

    const { data: oldSession, error: oldErr } = await plannerRepository.findSessionById(supabase, sessionId);
    if (oldErr || !oldSession) {
      throw notFound("Study session not found");
    }

    const { data: created, error: createErr } = await plannerRepository.createSession(supabase, {
      student_id: studentId,
      course_id: oldSession.course_id,
      assignment_id: oldSession.assignment_id,
      method_id: oldSession.method_id,
      method_reason: oldSession.method_reason,
      title: oldSession.title,
      planned_start: nextDate.toISOString(),
      planned_minutes: oldSession.planned_minutes,
      rescheduled_from: oldSession.id,
      status: "planned",
      auto_generated: false,
      student_edited: true,
    });
    if (createErr || !created) {
      throw mapSupabaseError(createErr, "Could not reschedule study session");
    }

    const { data: attachments } = await plannerRepository.listSessionAttachments(supabase, sessionId);
    const copyRows = (attachments ?? []).map((a) => ({
      session_id: created.id,
      material_id: a.material_id,
      personal_material_id: a.personal_material_id,
    }));
    if (copyRows.length > 0) {
      await plannerRepository.insertSessionMaterials(supabase, copyRows);
    }

    await plannerRepository.updateSession(supabase, sessionId, { status: "rescheduled" });
    return created;
  }

  // Marks a study session as missed.
  async markMissed(supabase: SupabaseClient, sessionId: string) {
    const { data, error } = await plannerRepository.updateSession(supabase, sessionId, {
      status: "missed",
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not mark session as missed");
    }
    return data;
  }

  // Updates a study session and marks it student_edited so regeneration never overwrites it.
  async updateSession(
    supabase: SupabaseClient,
    sessionId: string,
    payload: {
      title?: string;
      planned_start?: string;
      planned_minutes?: number;
      notes?: string | null;
    }
  ) {
    const patch: Record<string, unknown> = { student_edited: true };
    if (payload.title !== undefined) patch.title = payload.title;
    if (payload.planned_minutes !== undefined) patch.planned_minutes = payload.planned_minutes;
    if (payload.notes !== undefined) patch.notes = payload.notes;
    if (payload.planned_start !== undefined) {
      const d = new Date(payload.planned_start);
      if (Number.isNaN(d.getTime())) {
        throw badRequest("Invalid planned_start timestamp");
      }
      patch.planned_start = d.toISOString();
    }

    const { data, error } = await plannerRepository.updateSession(supabase, sessionId, patch);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update study session");
    }
    return data;
  }

  // Deletes a study session.
  async deleteSession(supabase: SupabaseClient, sessionId: string) {
    const { error } = await plannerRepository.deleteSession(supabase, sessionId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete study session");
    }
  }

  // Attaches a course material or personal material to a study session.
  async attachMaterial(
    supabase: SupabaseClient,
    sessionId: string,
    payload: { material_id?: string; personal_material_id?: string }
  ) {
    const { data, error } = await plannerRepository.insertSessionMaterials(supabase, [
      {
        session_id: sessionId,
        material_id: payload.material_id ?? null,
        personal_material_id: payload.personal_material_id ?? null,
      },
    ]);
    if (error || !data?.[0]) {
      throw mapSupabaseError(error, "Could not attach material to session");
    }
    return data[0];
  }

  // Detaches a material attachment from a study session.
  async detachMaterial(supabase: SupabaseClient, attachmentId: string) {
    const { error } = await plannerRepository.deleteSessionMaterial(supabase, attachmentId);
    if (error) {
      throw mapSupabaseError(error, "Could not detach material from session");
    }
  }

  // Lists the student's uploaded personal materials with pagination and signed download URLs.
  async listPersonalMaterials(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; q?: string; courseId?: string }
  ) {
    const { data, count, error } = await plannerRepository.listPersonalMaterials(supabase, studentId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load personal materials");
    }

    const items = await Promise.all(
      (data ?? []).map(async (m) => {
        const { data: signed } = await fileRepository.createSignedDownloadUrl(
          supabase,
          "personal-materials",
          m.file_path,
          3600
        );
        return { ...m, url: signed?.signedUrl ?? null };
      })
    );

    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Saves a personal material record uploaded to personal-materials and optionally links it to a session.
  async createPersonalMaterial(
    supabase: SupabaseClient,
    studentId: string,
    payload: {
      title: string;
      file_path: string;
      file_type?: string | null;
      course_id?: string | null;
      session_id?: string | null;
    }
  ) {
    if (!payload.file_path.startsWith(`${studentId}/`) || payload.file_path.includes("..")) {
      throw forbidden("Invalid personal material storage path");
    }

    let resolvedCourseId = payload.course_id ?? null;
    if (!resolvedCourseId && payload.session_id) {
      const { data: session } = await plannerRepository.findSessionById(supabase, payload.session_id);
      resolvedCourseId = session?.course_id ?? null;
    }

    const { data: created, error } = await plannerRepository.createPersonalMaterial(supabase, {
      student_id: studentId,
      course_id: resolvedCourseId,
      title: payload.title,
      file_path: payload.file_path,
      file_type: payload.file_type ?? null,
    });
    if (error || !created) {
      throw mapSupabaseError(error, "Could not save personal material");
    }

    if (payload.session_id) {
      const { error: linkErr } = await plannerRepository.insertSessionMaterials(supabase, [
        { session_id: payload.session_id, personal_material_id: created.id },
      ]);
      if (linkErr) {
        throw mapSupabaseError(linkErr, "Saved file, but could not link it to the session");
      }
    }

    return created;
  }

  // Lists the student's study tasks with pagination and filtering.
  async listStudyTasks(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; q?: string; status?: string; courseId?: string }
  ) {
    const { data, count, error } = await plannerRepository.listStudyTasks(supabase, studentId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load study tasks");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Creates a new study task for the student.
  async createStudyTask(
    supabase: SupabaseClient,
    studentId: string,
    payload: {
      title: string;
      course_id?: string | null;
      assignment_id?: string | null;
      quiz_id?: string | null;
      due_at?: string | null;
      priority: "low" | "medium" | "high";
      est_minutes?: number | null;
      confidence?: number | null;
    }
  ) {
    const { data, error } = await plannerRepository.createStudyTask(supabase, {
      student_id: studentId,
      course_id: payload.course_id ?? null,
      assignment_id: payload.assignment_id ?? null,
      quiz_id: payload.quiz_id ?? null,
      title: payload.title,
      due_at: payload.due_at ? new Date(payload.due_at).toISOString() : null,
      priority: payload.priority,
      est_minutes: payload.est_minutes ?? null,
      confidence: payload.confidence ?? null,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create study task");
    }
    return data;
  }

  // Updates an existing study task.
  async updateStudyTask(
    supabase: SupabaseClient,
    taskId: string,
    payload: {
      title?: string;
      due_at?: string | null;
      priority?: "low" | "medium" | "high";
      est_minutes?: number | null;
      status?: "pending" | "completed" | "overdue";
      confidence?: number | null;
    }
  ) {
    const updateData: Record<string, unknown> = { ...payload };
    if (payload.due_at !== undefined) {
      updateData.due_at = payload.due_at ? new Date(payload.due_at).toISOString() : null;
    }

    const { data, error } = await plannerRepository.updateStudyTask(supabase, taskId, updateData);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update study task");
    }
    return data;
  }

  // Deletes a study task.
  async deleteStudyTask(supabase: SupabaseClient, taskId: string) {
    const { error } = await plannerRepository.deleteStudyTask(supabase, taskId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete study task");
    }
  }

  // Reads planner preferences (returning defaults if none have been saved yet).
  async getPreferences(supabase: SupabaseClient, studentId: string) {
    const { data, error } = await plannerRepository.getPreferences(supabase, studentId);
    if (error) {
      throw mapSupabaseError(error, "Could not load planner preferences");
    }
    return (
      data ?? {
        student_id: studentId,
        remind_minutes: 15,
        daily_goal_min: 120,
        weekly_goal_min: 600,
        streaks_enabled: true,
        prefers_group: false,
      }
    );
  }

  // Saves the student's planner preferences and weekly study goal.
  async upsertPreferences(
    supabase: SupabaseClient,
    studentId: string,
    payload: {
      remind_minutes: number;
      daily_goal_min: number;
      weekly_goal_min: number;
      streaks_enabled: boolean;
      prefers_group: boolean;
    }
  ) {
    const { data, error } = await plannerRepository.upsertPreferences(supabase, {
      student_id: studentId,
      ...payload,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not save planner preferences");
    }
    return data;
  }

  // Deletes a personal material metadata entry belonging to the student.
  async deletePersonalMaterial(supabase: SupabaseClient, materialId: string) {
    const { error } = await plannerRepository.deletePersonalMaterial(supabase, materialId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete personal material");
    }
  }

  // Lists weekly study availability windows for the student.
  async listAvailability(
    supabase: SupabaseClient,
    studentId: string,
    params: { page: number; pageSize: number; weekday?: number }
  ) {
    const { data, count, error } = await plannerRepository.listAvailability(supabase, studentId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load study availability");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Adds a weekly study availability window for the student.
  async createAvailability(
    supabase: SupabaseClient,
    studentId: string,
    payload: { weekday: number; start_time: string; end_time: string }
  ) {
    const { data, error } = await plannerRepository.createAvailability(supabase, {
      student_id: studentId,
      weekday: payload.weekday,
      start_time: payload.start_time,
      end_time: payload.end_time,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not add study availability window");
    }
    return data;
  }

  // Deletes a weekly study availability window.
  async deleteAvailability(supabase: SupabaseClient, slotId: string) {
    const { error } = await plannerRepository.deleteAvailability(supabase, slotId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete study availability window");
    }
  }
}

export const plannerService = new PlannerService();

