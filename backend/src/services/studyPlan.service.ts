import type { SupabaseClient } from "@supabase/supabase-js";
import { plannerRepository } from "../repositories/planner.repository";
import {
  scoreAndRankMethods,
  type CourseKind,
  type StudyMethodRecord,
  type StudyMethodRuleRecord,
} from "./planner.service";
import { badRequest, mapSupabaseError } from "../utils/errors";

interface AvailabilitySlot {
  weekday: number;
  start_time: string;
  end_time: string;
}

interface TimeWindow {
  start: Date;
  end: Date;
  dayKey: string;
}

interface WorkItem {
  kind: "assignment" | "quiz" | "task" | "lesson";
  priorityScore: number;
  title: string;
  courseId: string;
  courseKind: CourseKind;
  assignmentId?: string | null;
  quizId?: string | null;
  lessonId?: string | null;
  dueAt?: Date | null;
  remainingMin: number;
  assessment: "assignment" | "quiz" | "none";
}

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((v) => Number(v || 0));
  return Math.max(0, Math.min(23, h)) * 60 + Math.max(0, Math.min(59, m));
}

function dayKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

// Expands weekly study_availability rows into concrete upcoming windows (falls back to 18:00 evening blocks).
function buildUpcomingWindows(
  now: Date,
  horizonDays: number,
  dailyCapMin: number,
  availability: AvailabilitySlot[]
): TimeWindow[] {
  const windows: TimeWindow[] = [];
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  for (let offset = 0; offset < horizonDays; offset++) {
    const day = new Date(startOfToday.getTime() + offset * 86400000);
    const weekday = day.getDay();
    const key = dayKeyOf(day);
    const matching = availability.filter((slot) => slot.weekday === weekday);

    if (matching.length > 0) {
      for (const slot of matching) {
        const sMin = parseTimeToMinutes(slot.start_time);
        const eMin = parseTimeToMinutes(slot.end_time);
        if (eMin <= sMin) continue;
        const start = new Date(day.getTime() + sMin * 60000);
        const end = new Date(day.getTime() + eMin * 60000);
        if (end.getTime() <= now.getTime() + 15 * 60000) continue;
        const clampedStart =
          start.getTime() < now.getTime() + 15 * 60000
            ? new Date(Math.ceil((now.getTime() + 15 * 60000) / 900000) * 900000)
            : start;
        if (end.getTime() - clampedStart.getTime() >= 25 * 60000) {
          windows.push({ start: clampedStart, end, dayKey: key });
        }
      }
    } else if (availability.length === 0) {
      // Synthesize a comfortable evening window when the student hasn't saved custom availability yet.
      const start = new Date(day.getTime() + 18 * 60 * 60000);
      const end = new Date(start.getTime() + Math.min(dailyCapMin, 240) * 60000);
      if (end.getTime() <= now.getTime() + 15 * 60000) continue;
      const clampedStart =
        start.getTime() < now.getTime() + 15 * 60000
          ? new Date(Math.ceil((now.getTime() + 15 * 60000) / 900000) * 900000)
          : start;
      if (end.getTime() - clampedStart.getTime() >= 25 * 60000) {
        windows.push({ start: clampedStart, end, dayKey: key });
      }
    }
  }

  return windows.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export class StudyPlanService {
  // Returns the student's active plan, recent plan jobs, and session counts.
  async getPlanState(supabase: SupabaseClient, studentId: string) {
    const [planRes, jobsRes, sessionsRes] = await Promise.all([
      supabase
        .from("study_plans")
        .select("*")
        .eq("student_id", studentId)
        .eq("status", "active")
        .order("generated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("plan_jobs")
        .select("*")
        .eq("student_id", studentId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("study_sessions")
        .select("id, status, auto_generated, student_edited, planned_start")
        .eq("student_id", studentId),
    ]);

    if (planRes.error) {
      throw mapSupabaseError(planRes.error, "Could not load study plan");
    }

    const nowMs = Date.now();
    const sessions = (sessionsRes.data ?? []) as Array<{
      id: string;
      status: string;
      auto_generated: boolean;
      student_edited: boolean;
      planned_start: string;
    }>;

    const autoUpcoming = sessions.filter(
      (s) =>
        s.auto_generated &&
        !s.student_edited &&
        s.status === "planned" &&
        new Date(s.planned_start).getTime() >= nowMs
    ).length;

    const protectedCount = sessions.filter(
      (s) =>
        s.student_edited ||
        !s.auto_generated ||
        s.status === "completed" ||
        s.status === "partial" ||
        s.status === "in_progress"
    ).length;

    return {
      plan: planRes.data ?? null,
      jobs: jobsRes.data ?? [],
      counts: {
        auto_upcoming: autoUpcoming,
        protected_sessions: protectedCount,
        total_sessions: sessions.length,
      },
    };
  }

  // Generates or non-destructively regenerates the student's automatic study plan.
  async generateStudyPlan(
    supabase: SupabaseClient,
    studentId: string,
    options: {
      horizon_days: number;
      daily_cap_min?: number;
      block_minutes: number;
      trigger_reason?: "manual" | "regenerate" | "enrollment_change" | "deadline_change";
    }
  ) {
    const now = new Date();
    const horizonDays = Math.min(60, Math.max(3, options.horizon_days || 14));
    const blockMin = Math.min(120, Math.max(25, options.block_minutes || 45));

    // Read planner preferences for default daily cap
    const prefsRes = await plannerRepository.getPreferences(supabase, studentId);
    const dailyCapMin = Math.min(
      720,
      Math.max(30, options.daily_cap_min ?? prefsRes.data?.daily_goal_min ?? 120)
    );

    // Reuse active plan or create one
    const { data: existingPlan } = await supabase
      .from("study_plans")
      .select("*")
      .eq("student_id", studentId)
      .eq("status", "active")
      .order("generated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let plan = existingPlan;
    if (!plan) {
      const { data: createdPlan, error: planErr } = await supabase
        .from("study_plans")
        .insert({
          student_id: studentId,
          title: "My Study Plan",
          horizon_days: horizonDays,
          daily_cap_min: dailyCapMin,
          status: "active",
        })
        .select("*")
        .single();
      if (planErr || !createdPlan) {
        throw mapSupabaseError(planErr, "Could not create study plan");
      }
      plan = createdPlan;
    }

    const triggerReason = options.trigger_reason ?? (existingPlan ? "regenerate" : "manual");

    const { data: job, error: jobErr } = await supabase
      .from("plan_jobs")
      .insert({
        student_id: studentId,
        plan_id: plan.id,
        trigger_reason: triggerReason,
        status: "processing",
        started_at: now.toISOString(),
        options: {
          horizon_days: horizonDays,
          daily_cap_min: dailyCapMin,
          block_minutes: blockMin,
        },
      })
      .select("*")
      .single();

    if (jobErr || !job) {
      throw mapSupabaseError(jobErr, "Could not start study plan job");
    }

    try {
      const horizonEnd = new Date(now.getTime() + horizonDays * 86400000);
      const lookaheadEnd = new Date(now.getTime() + (horizonDays + 7) * 86400000);

      // 1. Load enrolled courses, availability, methods/rules, existing sessions, tasks, progress
      const [
        enrollmentsRes,
        availabilityRes,
        methodsAndRules,
        sessionsRes,
        tasksRes,
        progressRes,
        submissionsRes,
        attemptsRes,
      ] = await Promise.all([
        supabase
          .from("enrollments")
          .select("course_id, courses(id, title, kind, status)")
          .eq("student_id", studentId)
          .eq("status", "active"),
        supabase
          .from("study_availability")
          .select("weekday, start_time, end_time")
          .eq("student_id", studentId),
        plannerRepository.listMethodsAndRules(supabase),
        supabase
          .from("study_sessions")
          .select("*")
          .eq("student_id", studentId),
        supabase
          .from("study_tasks")
          .select("id, course_id, title, due_at, priority, est_minutes, status")
          .eq("student_id", studentId)
          .eq("status", "pending"),
        supabase
          .from("lesson_progress")
          .select("lesson_id")
          .eq("student_id", studentId),
        supabase
          .from("submissions")
          .select("assignment_id")
          .eq("student_id", studentId),
        supabase
          .from("quiz_attempts")
          .select("quiz_id, passed")
          .eq("student_id", studentId),
      ]);

      const courses = (enrollmentsRes.data ?? [])
        .map((row: Record<string, unknown>) => {
          const c = Array.isArray(row.courses) ? row.courses[0] : row.courses;
          return c as { id: string; title: string; kind: CourseKind; status: string } | null;
        })
        .filter((c): c is { id: string; title: string; kind: CourseKind; status: string } => Boolean(c));

      const courseMap = new Map(courses.map((c) => [c.id, c]));
      const courseIds = courses.map((c) => c.id);

      // 2. Remove ONLY future unedited auto-generated planned sessions
      const allSessions = (sessionsRes.data ?? []) as Array<{
        id: string;
        status: string;
        auto_generated: boolean;
        student_edited: boolean;
        planned_start: string;
        planned_minutes: number;
      }>;

      const removableIds = allSessions
        .filter(
          (s) =>
            s.auto_generated &&
            !s.student_edited &&
            s.status === "planned" &&
            new Date(s.planned_start).getTime() >= now.getTime()
        )
        .map((s) => s.id);

      if (removableIds.length > 0) {
        await supabase.from("study_sessions").delete().in("id", removableIds);
      }

      const removableSet = new Set(removableIds);
      const preservedSessions = allSessions.filter((s) => !removableSet.has(s.id));

      // Build occupied intervals & per-day already scheduled minutes from preserved sessions
      const occupied: Array<{ start: number; end: number }> = [];
      const dayMinutes = new Map<string, number>();
      for (const s of preservedSessions) {
        if (s.status === "rescheduled" || s.status === "missed") continue;
        const st = new Date(s.planned_start);
        const en = st.getTime() + (s.planned_minutes || 45) * 60000;
        occupied.push({ start: st.getTime(), end: en });
        if (st.getTime() >= now.getTime() - 86400000 && st.getTime() <= horizonEnd.getTime()) {
          const dk = dayKeyOf(st);
          dayMinutes.set(dk, (dayMinutes.get(dk) ?? 0) + (s.planned_minutes || 45));
        }
      }

      // 3. Load course items (assignments, quizzes, modules & lessons)
      const [assignmentsRes, quizzesRes, modulesRes] =
        courseIds.length > 0
          ? await Promise.all([
              supabase
                .from("assignments")
                .select("id, course_id, title, due_at")
                .in("course_id", courseIds)
                .gte("due_at", now.toISOString())
                .lte("due_at", lookaheadEnd.toISOString())
                .order("due_at", { ascending: true }),
              supabase
                .from("quizzes")
                .select("id, course_id, title, due_at, duration_min")
                .in("course_id", courseIds)
                .gte("due_at", now.toISOString())
                .lte("due_at", lookaheadEnd.toISOString())
                .order("due_at", { ascending: true }),
              supabase
                .from("course_modules")
                .select("id, course_id, position, lessons(id, title, position, required, est_minutes)")
                .in("course_id", courseIds)
                .order("position", { ascending: true }),
            ])
          : [{ data: [] }, { data: [] }, { data: [] }];

      const completedLessons = new Set(
        ((progressRes.data ?? []) as Array<{ lesson_id: string }>).map((r) => r.lesson_id)
      );
      const submittedAssignments = new Set(
        ((submissionsRes.data ?? []) as Array<{ assignment_id: string }>).map((r) => r.assignment_id)
      );
      const passedQuizzes = new Set(
        ((attemptsRes.data ?? []) as Array<{ quiz_id: string; passed: boolean | null }>)
          .filter((a) => Boolean(a.passed))
          .map((a) => a.quiz_id)
      );

      // 4. Build prioritized work queue
      const workItems: WorkItem[] = [];

      for (const a of (assignmentsRes.data ?? []) as Array<{
        id: string;
        course_id: string;
        title: string;
        due_at: string;
      }>) {
        if (submittedAssignments.has(a.id)) continue;
        const course = courseMap.get(a.course_id);
        if (!course) continue;
        const due = new Date(a.due_at);
        const daysLeft = Math.max(0, (due.getTime() - now.getTime()) / 86400000);
        workItems.push({
          kind: "assignment",
          priorityScore: 1000 - daysLeft * 20,
          title: `Work on: ${a.title}`,
          courseId: course.id,
          courseKind: course.kind ?? "theory",
          assignmentId: a.id,
          dueAt: due,
          remainingMin: Math.max(blockMin, 90),
          assessment: "assignment",
        });
      }

      for (const q of (quizzesRes.data ?? []) as Array<{
        id: string;
        course_id: string;
        title: string;
        due_at: string;
        duration_min: number | null;
      }>) {
        if (passedQuizzes.has(q.id)) continue;
        const course = courseMap.get(q.course_id);
        if (!course) continue;
        const due = new Date(q.due_at);
        const daysLeft = Math.max(0, (due.getTime() - now.getTime()) / 86400000);
        workItems.push({
          kind: "quiz",
          priorityScore: 950 - daysLeft * 20,
          title: `Prepare for quiz: ${q.title}`,
          courseId: course.id,
          courseKind: course.kind ?? "theory",
          quizId: q.id,
          dueAt: due,
          remainingMin: Math.max(blockMin, (q.duration_min ?? 30) * 2),
          assessment: "quiz",
        });
      }

      for (const t of (tasksRes.data ?? []) as Array<{
        id: string;
        course_id: string | null;
        title: string;
        due_at: string | null;
        priority: string;
        est_minutes: number | null;
      }>) {
        const course = t.course_id ? courseMap.get(t.course_id) : undefined;
        const pBonus = t.priority === "high" ? 700 : t.priority === "medium" ? 500 : 350;
        workItems.push({
          kind: "task",
          priorityScore: pBonus,
          title: t.title,
          courseId: course?.id ?? "",
          courseKind: course?.kind ?? "theory",
          dueAt: t.due_at ? new Date(t.due_at) : null,
          remainingMin: Math.max(25, Math.min(180, t.est_minutes ?? 35)),
          assessment: "none",
        });
      }

      // Add up to 12 next incomplete required lessons across enrolled courses
      let lessonOrderPenalty = 0;
      const orderedModules = (modulesRes.data ?? []) as Array<{
        id: string;
        course_id: string;
        position: number;
        lessons: Array<{
          id: string;
          title: string;
          position: number;
          required: boolean | null;
          est_minutes: number | null;
        }>;
      }>;
      for (const mod of orderedModules) {
        const course = courseMap.get(mod.course_id);
        if (!course) continue;
        const sortedLessons = [...(mod.lessons ?? [])].sort((a, b) => a.position - b.position);
        for (const lesson of sortedLessons) {
          if (lesson.required === false || completedLessons.has(lesson.id)) continue;
          if (workItems.filter((w) => w.kind === "lesson").length >= 16) break;
          workItems.push({
            kind: "lesson",
            priorityScore: 300 - lessonOrderPenalty,
            title: `Lesson: ${lesson.title}`,
            courseId: course.id,
            courseKind: course.kind ?? "theory",
            lessonId: lesson.id,
            remainingMin: Math.max(25, Math.min(120, lesson.est_minutes ?? 45)),
            assessment: "none",
          });
          lessonOrderPenalty += 5;
        }
      }

      workItems.sort((a, b) => b.priorityScore - a.priorityScore);

      // 5. Pack work items into upcoming availability windows respecting daily cap & existing sessions
      const methods = (methodsAndRules.methods.data ?? []) as StudyMethodRecord[];
      const rules = (methodsAndRules.rules.data ?? []) as StudyMethodRuleRecord[];
      const windows = buildUpcomingWindows(
        now,
        horizonDays,
        dailyCapMin,
        (availabilityRes.data ?? []) as AvailabilitySlot[]
      );

      const newSessions: Array<Record<string, unknown>> = [];
      const unscheduled: Array<{ title: string; kind: string; reason: string }> = [];

      for (const item of workItems) {
        let safetyCounter = 0;
        while (item.remainingMin >= 20 && safetyCounter < 4) {
          safetyCounter += 1;
          const chunkMin = Math.min(blockMin, item.remainingMin);
          let placed = false;

          for (const win of windows) {
            const usedToday = dayMinutes.get(win.dayKey) ?? 0;
            if (usedToday + chunkMin > dailyCapMin) continue;

            // Step through window in 15-minute increments to find first free slot before due_at
            let cursorMs = win.start.getTime();
            const winEndMs = win.end.getTime();

            while (cursorMs + chunkMin * 60000 <= winEndMs) {
              const slotEndMs = cursorMs + chunkMin * 60000;
              if (item.dueAt && slotEndMs > item.dueAt.getTime()) {
                break;
              }
              const hit = occupied.some((occ) => overlaps(cursorMs, slotEndMs, occ.start, occ.end));
              if (!hit) {
                const startDate = new Date(cursorMs);
                const daysLeft = item.dueAt
                  ? Math.max(0, Math.round((item.dueAt.getTime() - startDate.getTime()) / 86400000))
                  : null;
                const ranked = scoreAndRankMethods(
                  {
                    courseKind: item.courseKind,
                    assessment: item.assessment,
                    daysLeft,
                    confidence: 3,
                    lastQuizScore: null,
                    sessionMinutes: chunkMin,
                  },
                  rules,
                  methods,
                  1
                );
                const best = ranked[0];

                newSessions.push({
                  student_id: studentId,
                  plan_id: plan.id,
                  course_id: item.courseId || null,
                  assignment_id: item.assignmentId ?? null,
                  quiz_id: item.quizId ?? null,
                  lesson_id: item.lessonId ?? null,
                  method_id: best?.method.id ?? null,
                  method_reason: best ? best.reasons.join(" ") : "Auto-scheduled study block.",
                  title: item.title,
                  planned_start: startDate.toISOString(),
                  planned_minutes: chunkMin,
                  status: "planned",
                  auto_generated: true,
                  student_edited: false,
                });

                occupied.push({ start: cursorMs, end: slotEndMs });
                dayMinutes.set(win.dayKey, usedToday + chunkMin);
                item.remainingMin -= chunkMin;
                placed = true;
                break;
              }
              cursorMs += 15 * 60000;
            }
            if (placed) break;
          }

          if (!placed) {
            unscheduled.push({
              title: item.title,
              kind: item.kind,
              reason: item.dueAt
                ? "Not enough free time before the deadline"
                : "Reached daily cap or horizon limit",
            });
            break;
          }
        }
      }

      if (newSessions.length > 0) {
        const { error: insertErr } = await supabase.from("study_sessions").insert(newSessions);
        if (insertErr) {
          throw mapSupabaseError(insertErr, "Could not save generated study sessions");
        }
      }

      const summary = {
        sessions_created: newSessions.length,
        removed_stale_auto: removableIds.length,
        preserved_sessions: preservedSessions.length,
        unscheduled_count: unscheduled.length,
        unscheduled_items: unscheduled.slice(0, 8),
        courses_covered: courseIds.length,
        generated_at: now.toISOString(),
      };

      const [{ data: updatedPlan }, { data: completedJob }] = await Promise.all([
        supabase
          .from("study_plans")
          .update({
            horizon_days: horizonDays,
            daily_cap_min: dailyCapMin,
            summary,
            generated_at: now.toISOString(),
            updated_at: now.toISOString(),
          })
          .eq("id", plan.id)
          .select("*")
          .single(),
        supabase
          .from("plan_jobs")
          .update({
            status: "completed",
            result: summary,
            completed_at: new Date().toISOString(),
          })
          .eq("id", job.id)
          .select("*")
          .single(),
      ]);

      await supabase.from("notifications").insert({
        user_id: studentId,
        type: "study_plan_ready",
        message: `Study plan updated: ${newSessions.length} session(s) scheduled over the next ${horizonDays} days.`,
        link: "/student/planner",
      });

      return {
        plan: updatedPlan ?? plan,
        job: completedJob ?? job,
        ...summary,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Study plan generation failed";
      await supabase
        .from("plan_jobs")
        .update({
          status: "failed",
          error_message: msg,
          completed_at: new Date().toISOString(),
        })
        .eq("id", job.id);
      throw err;
    }
  }

  // Privacy-safe aggregated course adherence (instructors / co-instructors / dept heads / admins).
  async getCourseAdherence(supabase: SupabaseClient, courseId: string) {
    const { data, error } = await supabase.rpc("get_course_study_adherence", {
      p_course_id: courseId,
    });
    if (error) {
      throw badRequest(error.message || "Could not load study adherence");
    }
    return data;
  }

  // Privacy-safe aggregated department adherence (department heads / admins).
  async getDepartmentAdherence(supabase: SupabaseClient, departmentId?: string | null) {
    const { data, error } = await supabase.rpc("get_department_study_adherence", {
      p_department_id: departmentId ?? null,
    });
    if (error) {
      throw badRequest(error.message || "Could not load department study adherence");
    }
    return data;
  }
}

export const studyPlanService = new StudyPlanService();
