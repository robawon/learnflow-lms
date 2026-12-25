import type { SupabaseClient } from "@supabase/supabase-js";
import { auditRepository } from "../repositories/audit.repository";
import { courseRepository } from "../repositories/course.repository";
import type { Profile } from "../types/models";
import { badRequest, forbidden, mapSupabaseError, notFound } from "../utils/errors";

// Resolves the target department ID: department heads are strictly locked to their own department.
function resolveTargetDepartment(caller: Profile, requestedDeptId?: string | null): string {
  if (caller.role === "admin") {
    const id = requestedDeptId || caller.department_id;
    if (!id) throw badRequest("Select a department first.");
    return id;
  }
  if (caller.role === "department_head") {
    if (!caller.department_id) {
      throw forbidden("No department is assigned to your account. Contact an administrator.");
    }
    if (requestedDeptId && requestedDeptId !== caller.department_id) {
      throw forbidden("You can only manage courses and assignments inside your own department.");
    }
    return caller.department_id;
  }
  throw forbidden("Department head or administrator access required.");
}

// Loads a course and verifies caller has authority over its department.
async function assertCourseInScope(supabase: SupabaseClient, caller: Profile, courseId: string) {
  const { data: course, error } = await supabase
    .from("courses")
    .select("id, title, department_id, instructor_id, status")
    .eq("id", courseId)
    .single();

  if (error || !course) {
    throw notFound("Course not found");
  }

  if (caller.role === "department_head") {
    if (!caller.department_id || course.department_id !== caller.department_id) {
      throw forbidden("You can only manage courses inside your own department.");
    }
  } else if (caller.role !== "admin") {
    throw forbidden("Department head or administrator access required.");
  }

  return course;
}

export class DeptAssignmentService {
  // Returns department workspace: summary stats, courses with instructors/counts, instructors list, and students list.
  async getWorkspace(supabase: SupabaseClient, caller: Profile, requestedDeptId?: string) {
    const deptId = resolveTargetDepartment(caller, requestedDeptId);

    const [deptRes, dashRes, coursesRes, staffRes, studentsRes] = await Promise.all([
      supabase.from("departments").select("id, name, code").eq("id", deptId).maybeSingle(),
      supabase.rpc("get_department_head_dashboard", { p_department_id: deptId }),
      supabase
        .from("courses")
        .select("id, title, description, category, kind, status, enrollment, instructor_id, department_id, created_at")
        .eq("department_id", deptId)
        .order("created_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("id, full_name, email, contact_email, user_code, role, status")
        .eq("department_id", deptId)
        .in("role", ["instructor", "department_head"])
        .eq("status", "active")
        .order("full_name", { ascending: true }),
      supabase
        .from("profiles")
        .select("id, full_name, email, contact_email, user_code, study_year, section, status")
        .eq("department_id", deptId)
        .eq("role", "student")
        .eq("status", "active")
        .order("full_name", { ascending: true }),
    ]);

    if (coursesRes.error) throw mapSupabaseError(coursesRes.error, "Could not load department courses");

    const courses = coursesRes.data ?? [];
    const courseIds = courses.map((c) => c.id);

    const [ciRes, enrRes] = courseIds.length
      ? await Promise.all([
          supabase
            .from("course_instructors")
            .select("course_id, instructor_id, role, profiles(id, full_name, email, user_code)")
            .in("course_id", courseIds),
          supabase
            .from("enrollments")
            .select("course_id, student_id, status")
            .in("course_id", courseIds)
            .in("status", ["active", "completed"]),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];

    const instructorsByCourse = new Map<
      string,
      Array<{ instructor_id: string; role: "owner" | "co"; full_name: string; email: string | null; user_code: string | null }>
    >();

    for (const row of (ciRes.data ?? []) as Array<{
      course_id: string;
      instructor_id: string;
      role: "owner" | "co";
      profiles?: { full_name?: string; email?: string | null; user_code?: string | null } | Array<{ full_name?: string; email?: string | null; user_code?: string | null }> | null;
    }>) {
      const prof = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      const list = instructorsByCourse.get(row.course_id) ?? [];
      list.push({
        instructor_id: row.instructor_id,
        role: row.role,
        full_name: prof?.full_name ?? "Instructor",
        email: prof?.email ?? null,
        user_code: prof?.user_code ?? null,
      });
      instructorsByCourse.set(row.course_id, list);
    }

    const enrolledCountByCourse = new Map<string, number>();
    for (const row of enrRes.data ?? []) {
      enrolledCountByCourse.set(row.course_id, (enrolledCountByCourse.get(row.course_id) ?? 0) + 1);
    }

    // Safely handle deployments where profiles.section wasn't migrated yet.
    let studentsList: Array<{
      id: string;
      full_name: string;
      email: string | null;
      contact_email: string | null;
      user_code: string | null;
      study_year: string | null;
      section: string | null;
      status: string;
    }> = [];

    if (studentsRes.error) {
      const fallback = await supabase
        .from("profiles")
        .select("id, full_name, email, contact_email, user_code, study_year, status")
        .eq("department_id", deptId)
        .eq("role", "student")
        .eq("status", "active")
        .order("full_name", { ascending: true });
      studentsList = (fallback.data ?? []).map((s) => ({ ...s, section: null }));
    } else {
      studentsList = (studentsRes.data ?? []).map((s) => ({ ...s, section: s.section ?? null }));
    }

    const years = Array.from(
      new Set(studentsList.map((s) => s.study_year?.trim()).filter((v): v is string => Boolean(v)))
    ).sort();
    const sections = Array.from(
      new Set(studentsList.map((s) => s.section?.trim()).filter((v): v is string => Boolean(v)))
    ).sort();

    return {
      department: deptRes.data ?? { id: deptId, name: "Department", code: "DEPT" },
      summary: dashRes.error ? null : dashRes.data,
      courses: courses.map((c) => ({
        ...c,
        instructors: instructorsByCourse.get(c.id) ?? [],
        enrolled_count: enrolledCountByCourse.get(c.id) ?? 0,
      })),
      instructors: staffRes.data ?? [],
      students: studentsList,
      filters: { years, sections },
    };
  }

  // Creates a new draft course inside the department and assigns its owner instructor.
  async createCourse(
    supabase: SupabaseClient,
    caller: Profile,
    payload: {
      title: string;
      description?: string | null;
      category?: string | null;
      kind: "theory" | "problem_solving" | "programming" | "writing";
      instructorId: string;
      departmentId?: string;
      objectives?: string | null;
      prerequisites?: string | null;
    }
  ) {
    const deptId = resolveTargetDepartment(caller, payload.departmentId);

    const { data: instructor, error: iErr } = await supabase
      .from("profiles")
      .select("id, full_name, role, status, department_id")
      .eq("id", payload.instructorId)
      .single();

    if (iErr || !instructor) {
      throw badRequest("Selected instructor was not found.");
    }
    if (instructor.status !== "active" || !["instructor", "department_head"].includes(instructor.role)) {
      throw badRequest("Only active instructors can be assigned to a course.");
    }
    if (caller.role === "department_head" && instructor.department_id !== deptId) {
      throw forbidden("You can only assign instructors from your own department.");
    }

    const { data: created, error } = await supabase
      .from("courses")
      .insert({
        title: payload.title,
        description: payload.description ?? null,
        category: payload.category ?? null,
        kind: payload.kind,
        objectives: payload.objectives ?? null,
        prerequisites: payload.prerequisites ?? null,
        instructor_id: instructor.id,
        department_id: deptId,
        enrollment: "restricted",
        status: "draft",
      })
      .select("*")
      .single();

    if (error || !created) {
      throw mapSupabaseError(error, "Could not create course");
    }

    await supabase.from("course_instructors").upsert({
      course_id: created.id,
      instructor_id: instructor.id,
      role: "owner",
      assigned_by: caller.id,
    });

    await auditRepository
      .record(supabase, {
        actor_id: caller.id,
        action: "course.created_by_dept",
        entity_type: "course",
        entity_id: created.id,
        metadata: {
          title: created.title,
          department_id: deptId,
          instructor_id: instructor.id,
        },
      })
      .catch(() => undefined);

    return created;
  }

  // Assigns an owner or co-instructor to a course inside the caller's department.
  async assignInstructor(
    supabase: SupabaseClient,
    caller: Profile,
    courseId: string,
    payload: { instructorId: string; role: "owner" | "co" }
  ) {
    const course = await assertCourseInScope(supabase, caller, courseId);

    const { data: instructor, error: iErr } = await supabase
      .from("profiles")
      .select("id, full_name, email, user_code, role, status, department_id")
      .eq("id", payload.instructorId)
      .single();

    if (iErr || !instructor) {
      throw notFound("Instructor not found.");
    }
    if (instructor.status !== "active" || !["instructor", "department_head"].includes(instructor.role)) {
      throw badRequest("Only active instructors can be assigned to a course.");
    }
    if (caller.role === "department_head" && instructor.department_id !== course.department_id) {
      throw forbidden("Instructors must belong to the same department as the course.");
    }

    // Demote previous owner to co when assigning a new owner.
    if (payload.role === "owner") {
      await supabase
        .from("course_instructors")
        .update({ role: "co" })
        .eq("course_id", courseId)
        .eq("role", "owner")
        .neq("instructor_id", instructor.id);

      await supabase
        .from("courses")
        .update({ instructor_id: instructor.id })
        .eq("id", courseId);
    }

    const { error } = await supabase.from("course_instructors").upsert({
      course_id: courseId,
      instructor_id: instructor.id,
      role: payload.role,
      assigned_by: caller.id,
    });

    if (error) {
      throw mapSupabaseError(error, "Could not assign instructor to course");
    }

    await auditRepository
      .record(supabase, {
        actor_id: caller.id,
        action: "course.instructor_assigned",
        entity_type: "course",
        entity_id: courseId,
        metadata: { instructor_id: instructor.id, role: payload.role },
      })
      .catch(() => undefined);

    return {
      course_id: courseId,
      instructor_id: instructor.id,
      role: payload.role,
      full_name: instructor.full_name,
      email: instructor.email,
      user_code: instructor.user_code,
    };
  }

  // Removes an instructor from a course (prevents leaving a course without an owner).
  async removeInstructor(
    supabase: SupabaseClient,
    caller: Profile,
    courseId: string,
    instructorId: string
  ) {
    const course = await assertCourseInScope(supabase, caller, courseId);
    if (course.instructor_id === instructorId) {
      throw badRequest("Assign a new primary owner before removing the current course owner.");
    }

    const { error } = await supabase
      .from("course_instructors")
      .delete()
      .eq("course_id", courseId)
      .eq("instructor_id", instructorId);

    if (error) {
      throw mapSupabaseError(error, "Could not remove instructor");
    }

    await auditRepository
      .record(supabase, {
        actor_id: caller.id,
        action: "course.instructor_removed",
        entity_type: "course",
        entity_id: courseId,
        metadata: { instructor_id: instructorId },
      })
      .catch(() => undefined);
  }

  // Bulk assigns students by individual IDs, CSV user codes/emails, study year, or year + section.
  async assignStudents(
    supabase: SupabaseClient,
    caller: Profile,
    courseId: string,
    payload: {
      mode: "individual" | "codes_csv" | "year" | "year_section";
      studentIds?: string[];
      identifiers?: string[];
      studyYear?: string;
      section?: string;
    }
  ) {
    const course = await assertCourseInScope(supabase, caller, courseId);
    const deptId = course.department_id;

    let candidateProfiles: Array<{ id: string; full_name: string; user_code: string | null }> = [];
    const errors: string[] = [];

    if (payload.mode === "individual") {
      const ids = Array.from(new Set(payload.studentIds ?? []));
      if (ids.length === 0) throw badRequest("Select at least one student.");

      let query = supabase
        .from("profiles")
        .select("id, full_name, user_code, department_id")
        .in("id", ids)
        .eq("role", "student")
        .eq("status", "active");
      if (caller.role === "department_head" && deptId) {
        query = query.eq("department_id", deptId);
      }

      const { data, error } = await query;
      if (error) throw mapSupabaseError(error, "Could not look up selected students");
      candidateProfiles = data ?? [];
      if (candidateProfiles.length < ids.length) {
        errors.push(`${ids.length - candidateProfiles.length} selected account(s) were skipped (inactive, non-student, or outside department).`);
      }
    } else if (payload.mode === "codes_csv") {
      const rawIds = Array.from(
        new Set((payload.identifiers ?? []).map((v) => v.trim().toLowerCase()).filter(Boolean))
      );
      if (rawIds.length === 0) throw badRequest("Provide at least one student ID code or email.");

      let query = supabase
        .from("profiles")
        .select("id, full_name, user_code, email, contact_email, department_id")
        .eq("role", "student")
        .eq("status", "active");
      if (caller.role === "department_head" && deptId) {
        query = query.eq("department_id", deptId);
      }

      const { data, error } = await query;
      if (error) throw mapSupabaseError(error, "Could not search department students");

      const allStudents = data ?? [];
      const matched = new Map<string, { id: string; full_name: string; user_code: string | null }>();
      for (const token of rawIds) {
        const hit = allStudents.find(
          (s) =>
            (s.user_code && s.user_code.trim().toLowerCase() === token) ||
            (s.email && s.email.trim().toLowerCase() === token) ||
            (s.contact_email && s.contact_email.trim().toLowerCase() === token)
        );
        if (hit) {
          matched.set(hit.id, { id: hit.id, full_name: hit.full_name, user_code: hit.user_code });
        } else {
          errors.push(`Not found in department: ${token}`);
        }
      }
      candidateProfiles = Array.from(matched.values());
    } else if (payload.mode === "year" || payload.mode === "year_section") {
      const year = payload.studyYear?.trim();
      if (!year) throw badRequest("Specify a study year.");
      const section = payload.mode === "year_section" ? payload.section?.trim() : undefined;
      if (payload.mode === "year_section" && !section) {
        throw badRequest("Specify a section for year/section assignment.");
      }

      let query = supabase
        .from("profiles")
        .select("id, full_name, user_code")
        .eq("role", "student")
        .eq("status", "active")
        .ilike("study_year", year);

      if (deptId) {
        query = query.eq("department_id", deptId);
      }
      if (section) {
        query = query.ilike("section", section);
      }

      const { data, error } = await query;
      if (error) throw mapSupabaseError(error, "Could not filter students by year/section");
      candidateProfiles = data ?? [];
    }

    if (candidateProfiles.length === 0) {
      return {
        enrolled: 0,
        already_enrolled: 0,
        skipped: errors.length,
        errors: errors.length > 0 ? errors : ["No matching active students found in this department."],
      };
    }

    const { data: existingRows } = await supabase
      .from("enrollments")
      .select("student_id, status")
      .eq("course_id", courseId)
      .in("student_id", candidateProfiles.map((p) => p.id));

    const alreadyActive = new Set(
      (existingRows ?? [])
        .filter((e) => e.status === "active" || e.status === "completed")
        .map((e) => e.student_id)
    );

    const toEnroll = candidateProfiles.filter((p) => !alreadyActive.has(p.id));
    if (toEnroll.length > 0) {
      const upsertRows = toEnroll.map((p) => ({
        course_id: courseId,
        student_id: p.id,
        status: "active" as const,
        assigned_by: caller.id,
      }));
      const { error } = await supabase
        .from("enrollments")
        .upsert(upsertRows, { onConflict: "student_id,course_id" });
      if (error) {
        throw mapSupabaseError(error, "Could not enroll students");
      }
    }

    await auditRepository
      .record(supabase, {
        actor_id: caller.id,
        action: "course.students_assigned",
        entity_type: "course",
        entity_id: courseId,
        metadata: {
          mode: payload.mode,
          enrolled: toEnroll.length,
          already_enrolled: alreadyActive.size,
          study_year: payload.studyYear ?? null,
          section: payload.section ?? null,
        },
      })
      .catch(() => undefined);

    return {
      enrolled: toEnroll.length,
      already_enrolled: alreadyActive.size,
      skipped: errors.length,
      errors,
    };
  }

  // Removes a student's enrollment from a course in the caller's department.
  async removeStudent(
    supabase: SupabaseClient,
    caller: Profile,
    courseId: string,
    studentId: string
  ) {
    await assertCourseInScope(supabase, caller, courseId);

    const { error } = await supabase
      .from("enrollments")
      .delete()
      .eq("course_id", courseId)
      .eq("student_id", studentId);

    if (error) {
      throw mapSupabaseError(error, "Could not remove student from course");
    }

    await auditRepository
      .record(supabase, {
        actor_id: caller.id,
        action: "course.student_removed",
        entity_type: "course",
        entity_id: courseId,
        metadata: { student_id: studentId },
      })
      .catch(() => undefined);
  }

  // Read-only department head view of enrolled students, lesson completion, and assignment average.
  async getCourseProgress(supabase: SupabaseClient, caller: Profile, courseId: string) {
    await assertCourseInScope(supabase, caller, courseId);

    const { data: course, error: cErr } = await courseRepository.findByIdWithContent(supabase, courseId);
    if (cErr || !course) throw notFound("Course not found");

    const lessonIds = (course.course_modules ?? []).flatMap((m: { lessons?: Array<{ id: string }> }) =>
      (m.lessons ?? []).map((l) => l.id)
    );

    const [enrollRes, progressRes, assignmentsRes] = await Promise.all([
      supabase
        .from("enrollments")
        .select("student_id, status, enrolled_at, profiles(id, full_name, email, user_code, study_year, section)")
        .eq("course_id", courseId)
        .in("status", ["active", "completed"])
        .order("enrolled_at", { ascending: false }),
      courseRepository.listLessonProgressForLessons(supabase, lessonIds),
      courseRepository.listAssignmentsForGradebook(supabase, courseId),
    ]);

    if (enrollRes.error) throw mapSupabaseError(enrollRes.error, "Could not load course roster");

    const assignments = assignmentsRes.data ?? [];
    const assignmentIds = assignments.map((a) => a.id);
    const subsRes = assignmentIds.length
      ? await courseRepository.listSubmissionsForAssignments(supabase, assignmentIds)
      : { data: [] as Array<{ student_id: string; assignment_id: string; score: number | null; submitted_at: string }>, error: null };

    const doneMap = new Map<string, number>();
    for (const lp of progressRes.data ?? []) {
      doneMap.set(lp.student_id, (doneMap.get(lp.student_id) ?? 0) + 1);
    }

    const maxByAssignment = new Map<string, number>();
    for (const a of assignments) {
      maxByAssignment.set(a.id, Number(a.max_score ?? 100));
    }

    const subStats = new Map<string, { submitted: number; earned: number; possible: number; lastSubmitted: string | null }>();
    for (const sub of subsRes.data ?? []) {
      const curr = subStats.get(sub.student_id) ?? { submitted: 0, earned: 0, possible: 0, lastSubmitted: null };
      curr.submitted += 1;
      if (sub.score !== null) {
        curr.earned += Number(sub.score);
        curr.possible += maxByAssignment.get(sub.assignment_id) ?? 100;
      }
      if (!curr.lastSubmitted || sub.submitted_at > curr.lastSubmitted) {
        curr.lastSubmitted = sub.submitted_at;
      }
      subStats.set(sub.student_id, curr);
    }

    const students = (enrollRes.data ?? []).map((enr) => {
      const rawProf = enr.profiles as unknown as
        | { id: string; full_name: string; email: string | null; user_code?: string | null; study_year?: string | null; section?: string | null }
        | Array<{ id: string; full_name: string; email: string | null; user_code?: string | null; study_year?: string | null; section?: string | null }>
        | null;
      const p = Array.isArray(rawProf) ? rawProf[0] : rawProf;
      const completedLessons = doneMap.get(enr.student_id) ?? 0;
      const stats = subStats.get(enr.student_id);

      return {
        student_id: enr.student_id,
        full_name: p?.full_name ?? "Student",
        email: p?.email ?? null,
        user_code: p?.user_code ?? null,
        study_year: p?.study_year ?? null,
        section: p?.section ?? null,
        enrollment_status: enr.status,
        completed_lessons: completedLessons,
        total_lessons: lessonIds.length,
        progress_percent: lessonIds.length > 0 ? Math.round((completedLessons / lessonIds.length) * 100) : 0,
        submitted_count: stats?.submitted ?? 0,
        total_assignments: assignments.length,
        average_percent:
          stats && stats.possible > 0 ? Math.round((stats.earned / stats.possible) * 1000) / 10 : null,
        last_activity_at: stats?.lastSubmitted ?? enr.enrolled_at,
      };
    });

    return {
      course: {
        id: course.id,
        title: course.title,
        status: course.status,
      },
      total_lessons: lessonIds.length,
      total_assignments: assignments.length,
      students,
    };
  }
}

export const deptAssignmentService = new DeptAssignmentService();
