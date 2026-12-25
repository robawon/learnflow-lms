"use client";

import React, { useEffect, useMemo, useState } from "react";
import Flash from "@/components/ui/Flash";
import GlowCard from "@/components/ui/GlowCard";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch } from "@/lib/api/client";
import type { Department } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

interface AssignedInstructor {
  instructor_id: string;
  role: "owner" | "co";
  full_name: string;
  email: string | null;
  user_code: string | null;
}

interface DeptCourse {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  kind: string;
  status: string;
  instructor_id: string;
  department_id: string;
  instructors: AssignedInstructor[];
  enrolled_count: number;
}

interface DeptStaff {
  id: string;
  full_name: string;
  email: string | null;
  user_code: string | null;
  role: string;
}

interface DeptStudent {
  id: string;
  full_name: string;
  email: string | null;
  contact_email: string | null;
  user_code: string | null;
  study_year: string | null;
  section: string | null;
}

interface WorkspacePayload {
  department: { id: string; name: string; code: string };
  courses: DeptCourse[];
  instructors: DeptStaff[];
  students: DeptStudent[];
  filters: { years: string[]; sections: string[] };
}

interface CourseProgressStudent {
  student_id: string;
  full_name: string;
  email: string | null;
  user_code: string | null;
  study_year: string | null;
  section: string | null;
  enrollment_status: string;
  completed_lessons: number;
  total_lessons: number;
  progress_percent: number;
  submitted_count: number;
  total_assignments: number;
  average_percent: number | null;
  last_activity_at: string;
}

interface CourseProgressPayload {
  course: { id: string; title: string; status: string };
  total_lessons: number;
  total_assignments: number;
  students: CourseProgressStudent[];
}

// Department Head workspace client: create courses, assign owner/co instructors,
// bulk assign students (individual, CSV/IDs, year, year+section), and monitor read-only progress.
export default function DeptCoursesClient({
  isAdmin,
  departments,
  initialDepartmentId,
}: {
  isAdmin: boolean;
  departments: Department[];
  initialDepartmentId: string;
}) {
  const [selectedDeptId, setSelectedDeptId] = useState(initialDepartmentId);
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Selected course & management tab
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"instructors" | "students" | "progress">("students");
  const [progressData, setProgressData] = useState<CourseProgressPayload | null>(null);
  const [loadingProgress, setLoadingProgress] = useState(false);

  // Create course form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newKind, setNewKind] = useState<"theory" | "problem_solving" | "programming" | "writing">("theory");
  const [newInstructorId, setNewInstructorId] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creatingCourse, setCreatingCourse] = useState(false);

  // Assign instructor state
  const [pickInstructorId, setPickInstructorId] = useState("");
  const [pickInstructorRole, setPickInstructorRole] = useState<"owner" | "co">("co");
  const [assigningInst, setAssigningInst] = useState(false);

  // Bulk student assignment state
  const [enrollMode, setEnrollMode] = useState<"individual" | "codes_csv" | "year" | "year_section">("individual");
  const [studentSearch, setStudentSearch] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [csvText, setCsvText] = useState("");
  const [targetYear, setTargetYear] = useState("");
  const [targetSection, setTargetSection] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const [enrollSummary, setEnrollSummary] = useState<{
    enrolled: number;
    already_enrolled: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  async function loadWorkspace(deptId: string) {
    setLoading(true);
    setError(null);
    try {
      const qs = deptId ? `?departmentId=${encodeURIComponent(deptId)}` : "";
      const data = await apiFetch<WorkspacePayload>(`/departments/workspace${qs}`);
      setWorkspace(data);
      if (data.instructors.length > 0 && !newInstructorId) {
        setNewInstructorId(data.instructors[0].id);
        setPickInstructorId(data.instructors[0].id);
      }
      if (data.filters.years.length > 0 && !targetYear) {
        setTargetYear(data.filters.years[0]);
      }
      if (data.filters.sections.length > 0 && !targetSection) {
        setTargetSection(data.filters.sections[0]);
      }
      if (data.courses.length > 0) {
        setActiveCourseId((prev) =>
          prev && data.courses.some((c) => c.id === prev) ? prev : data.courses[0].id
        );
      } else {
        setActiveCourseId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load department workspace.");
    } finally {
      setLoading(false);
    }
  }

  async function loadCourseProgress(courseId: string) {
    setLoadingProgress(true);
    try {
      const data = await apiFetch<CourseProgressPayload>(`/departments/courses/${courseId}/progress`);
      setProgressData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load course progress.");
      setProgressData(null);
    } finally {
      setLoadingProgress(false);
    }
  }

  useEffect(() => {
    void loadWorkspace(selectedDeptId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDeptId]);

  useEffect(() => {
    if (!activeCourseId) {
      setProgressData(null);
      return;
    }
    if (activeTab === "progress" || activeTab === "students") {
      void loadCourseProgress(activeCourseId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCourseId, activeTab]);

  const activeCourse = useMemo(
    () => workspace?.courses.find((c) => c.id === activeCourseId) ?? null,
    [workspace, activeCourseId]
  );

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    const list = workspace?.students ?? [];
    if (!q) return list;
    return list.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        (s.user_code ?? "").toLowerCase().includes(q) ||
        (s.email ?? "").toLowerCase().includes(q) ||
        (s.contact_email ?? "").toLowerCase().includes(q) ||
        (s.study_year ?? "").toLowerCase().includes(q) ||
        (s.section ?? "").toLowerCase().includes(q)
    );
  }, [workspace, studentSearch]);

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newInstructorId || creatingCourse) return;
    setCreatingCourse(true);
    setError(null);
    setMsg(null);
    try {
      const created = await apiFetch<{ id: string; title: string }>("/departments/courses", {
        method: "POST",
        body: JSON.stringify({
          title: newTitle.trim(),
          category: newCategory.trim() || null,
          kind: newKind,
          instructorId: newInstructorId,
          departmentId: isAdmin ? selectedDeptId : undefined,
          description: newDescription.trim() || null,
        }),
      });
      setNewTitle("");
      setNewCategory("");
      setNewDescription("");
      setShowCreateForm(false);
      setMsg(`Created course "${created.title}" and assigned owner instructor.`);
      await loadWorkspace(selectedDeptId);
      setActiveCourseId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create course.");
    } finally {
      setCreatingCourse(false);
    }
  }

  async function handleAssignInstructor(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCourse || !pickInstructorId || assigningInst) return;
    setAssigningInst(true);
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/departments/courses/${activeCourse.id}/instructors`, {
        method: "PUT",
        body: JSON.stringify({
          instructorId: pickInstructorId,
          role: pickInstructorRole,
        }),
      });
      setMsg("Instructor assignment updated.");
      await loadWorkspace(selectedDeptId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign instructor.");
    } finally {
      setAssigningInst(false);
    }
  }

  async function handleRemoveInstructor(instructorId: string) {
    if (!activeCourse) return;
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/departments/courses/${activeCourse.id}/instructors/${instructorId}`, {
        method: "DELETE",
      });
      setMsg("Removed co-instructor from course.");
      await loadWorkspace(selectedDeptId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove instructor.");
    }
  }

  function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  }

  async function handleAssignStudents(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCourse || enrolling) return;
    setEnrolling(true);
    setError(null);
    setMsg(null);
    setEnrollSummary(null);

    try {
      let body: Record<string, unknown>;
      if (enrollMode === "individual") {
        body = { mode: "individual", studentIds: selectedStudentIds };
      } else if (enrollMode === "codes_csv") {
        const identifiers = csvText
          .split(/[\r\n,;]+/)
          .map((s) => s.trim())
          .filter((s) => s && s.toLowerCase() !== "user_code" && s.toLowerCase() !== "email" && s.toLowerCase() !== "id");
        body = { mode: "codes_csv", identifiers };
      } else if (enrollMode === "year") {
        body = { mode: "year", studyYear: targetYear.trim() };
      } else {
        body = {
          mode: "year_section",
          studyYear: targetYear.trim(),
          section: targetSection.trim(),
        };
      }

      const result = await apiFetch<{
        enrolled: number;
        already_enrolled: number;
        skipped: number;
        errors: string[];
      }>(`/departments/courses/${activeCourse.id}/students`, {
        method: "POST",
        body: JSON.stringify(body),
      });

      setEnrollSummary(result);
      setSelectedStudentIds([]);
      setMsg(`Enrolled ${result.enrolled} student(s) in "${activeCourse.title}".`);
      await Promise.all([loadWorkspace(selectedDeptId), loadCourseProgress(activeCourse.id)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign students.");
    } finally {
      setEnrolling(false);
    }
  }

  async function handleRemoveStudent(studentId: string) {
    if (!activeCourse) return;
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/departments/courses/${activeCourse.id}/students/${studentId}`, {
        method: "DELETE",
      });
      setMsg("Removed student from course.");
      await Promise.all([loadWorkspace(selectedDeptId), loadCourseProgress(activeCourse.id)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove student.");
    }
  }

  function toggleStudentPick(id: string) {
    setSelectedStudentIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && departments.length > 0 && (
            <label className="flex items-center gap-2 text-xs font-semibold text-muted">
              <span>Department:</span>
              <select
                value={selectedDeptId}
                onChange={(e) => setSelectedDeptId(e.target.value)}
                className="input w-auto py-1.5 text-sm"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </label>
          )}
          {workspace && (
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              {workspace.courses.length} course(s) &middot; {workspace.instructors.length} instructor(s) &middot;{" "}
              {workspace.students.length} student(s)
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="btn text-sm"
        >
          {showCreateForm ? "Cancel" : "+ New Course"}
        </button>
      </div>

      <Flash msg={msg ?? undefined} error={error ?? undefined} />

      {/* Create Course Form */}
      {showCreateForm && (
        <form onSubmit={handleCreateCourse} className="card space-y-4 border-primary/30">
          <h2 className="font-serif text-lg font-bold text-main">Create Department Course</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-muted">
              Course title
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Data Structures & Algorithms"
                className="input mt-1"
              />
            </label>
            <label className="block text-xs font-semibold text-muted">
              Owner instructor
              <select
                required
                value={newInstructorId}
                onChange={(e) => setNewInstructorId(e.target.value)}
                className="input mt-1"
              >
                <option value="">Select instructor...</option>
                {(workspace?.instructors ?? []).map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.full_name} {inst.user_code ? `(${inst.user_code})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-muted">
              Category
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="e.g. Computer Science"
                className="input mt-1"
              />
            </label>
            <label className="block text-xs font-semibold text-muted">
              Course type
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as typeof newKind)}
                className="input mt-1"
              >
                <option value="theory">Theory</option>
                <option value="problem_solving">Problem solving</option>
                <option value="programming">Programming</option>
                <option value="writing">Writing / project</option>
              </select>
            </label>
          </div>
          <label className="block text-xs font-semibold text-muted">
            Description (optional)
            <textarea
              rows={2}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              className="input mt-1"
            />
          </label>
          <button type="submit" disabled={creatingCourse} className="btn text-sm disabled:opacity-60">
            {creatingCourse ? "Creating..." : "Create & Assign Owner"}
          </button>
        </form>
      )}

      {loading ? (
        <div className="card py-10 text-center text-sm text-muted">Loading department courses...</div>
      ) : !workspace || workspace.courses.length === 0 ? (
        <div className="card py-10 text-center space-y-2">
          <p className="font-semibold text-main">No courses in this department yet</p>
          <p className="text-sm text-muted">Create a course above to assign instructors and enroll students.</p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Course List Column */}
          <div className="lg:col-span-4 space-y-3">
            {workspace.courses.map((c) => {
              const selected = c.id === activeCourseId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setActiveCourseId(c.id);
                    setEnrollSummary(null);
                  }}
                  className={`w-full text-left rounded-2xl border p-4 transition ${
                    selected
                      ? "border-primary bg-primary-subtle/40 shadow-sm"
                      : "border-border bg-surface hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-main leading-snug">{c.title}</h3>
                    <StatusBadge status={c.status} size="sm" />
                  </div>
                  <p className="mt-1.5 text-xs text-muted">
                    {c.enrolled_count} student(s) &middot; {c.instructors.length} instructor(s)
                  </p>
                  {c.instructors.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {c.instructors.map((i) => (
                        <span
                          key={i.instructor_id}
                          className="rounded bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-main border border-border"
                        >
                          {i.full_name} ({i.role})
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Course Management Panel */}
          <div className="lg:col-span-8 space-y-5">
            {activeCourse && (
              <GlowCard glowColor="blue" className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-4">
                  <div>
                    <h2 className="font-serif text-2xl font-bold text-main">{activeCourse.title}</h2>
                    <p className="text-xs text-muted mt-0.5">
                      {activeCourse.category ?? "General"} &middot; {activeCourse.enrolled_count} enrolled student(s)
                    </p>
                  </div>
                  <StatusBadge status={activeCourse.status} />
                </div>

                {/* Tabs */}
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { key: "students", label: "Assign Students" },
                      { key: "instructors", label: "Instructors" },
                      { key: "progress", label: "Progress (Read-Only)" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setActiveTab(t.key)}
                      className={activeTab === t.key ? "btn text-xs py-2" : "btn-ghost text-xs py-2"}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Instructors Tab */}
                {activeTab === "instructors" && (
                  <div className="space-y-4">
                    <form onSubmit={handleAssignInstructor} className="rounded-xl border border-border bg-surface-2/40 p-4 space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-muted">
                        Assign Instructor
                      </p>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <select
                          required
                          value={pickInstructorId}
                          onChange={(e) => setPickInstructorId(e.target.value)}
                          className="input sm:col-span-2 text-sm"
                        >
                          <option value="">Select instructor...</option>
                          {workspace.instructors.map((inst) => (
                            <option key={inst.id} value={inst.id}>
                              {inst.full_name} {inst.user_code ? `(${inst.user_code})` : ""}
                            </option>
                          ))}
                        </select>
                        <select
                          value={pickInstructorRole}
                          onChange={(e) => setPickInstructorRole(e.target.value as "owner" | "co")}
                          className="input text-sm"
                        >
                          <option value="co">Co-instructor</option>
                          <option value="owner">Primary Owner</option>
                        </select>
                      </div>
                      <button type="submit" disabled={assigningInst} className="btn text-xs disabled:opacity-60">
                        {assigningInst ? "Assigning..." : "Assign Instructor"}
                      </button>
                    </form>

                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-muted">
                        Assigned Teaching Team ({activeCourse.instructors.length})
                      </p>
                      {activeCourse.instructors.map((inst) => (
                        <div
                          key={inst.instructor_id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm"
                        >
                          <div>
                            <p className="font-semibold text-main">
                              {inst.full_name}{" "}
                              <span className="ml-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-primary">
                                {inst.role}
                              </span>
                            </p>
                            <p className="text-xs text-muted">
                              {inst.user_code ? `${inst.user_code} · ` : ""}
                              {inst.email ?? "No email"}
                            </p>
                          </div>
                          {inst.instructor_id !== activeCourse.instructor_id && (
                            <button
                              type="button"
                              onClick={() => void handleRemoveInstructor(inst.instructor_id)}
                              className="btn-danger text-xs py-1.5 px-3"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Students Tab */}
                {activeTab === "students" && (
                  <div className="space-y-5">
                    <form onSubmit={handleAssignStudents} className="rounded-xl border border-border bg-surface-2/40 p-4 space-y-4">
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { id: "individual", label: "Individual" },
                            { id: "codes_csv", label: "CSV / ID List" },
                            { id: "year", label: "All Year N" },
                            { id: "year_section", label: "Year + Section" },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setEnrollMode(m.id)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition ${
                              enrollMode === m.id
                                ? "border-primary bg-primary text-white"
                                : "border-border bg-surface text-main hover:border-primary/40"
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      {enrollMode === "individual" && (
                        <div className="space-y-2">
                          <input
                            type="search"
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            placeholder="Search student by name, ID code, email, year, or section..."
                            className="input text-xs"
                          />
                          <div className="max-h-52 overflow-y-auto rounded-xl border border-border bg-surface divide-y divide-border/50">
                            {filteredStudents.map((st) => {
                              const checked = selectedStudentIds.includes(st.id);
                              return (
                                <label
                                  key={st.id}
                                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-surface-2/50 cursor-pointer"
                                >
                                  <span className="flex items-center gap-2.5 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleStudentPick(st.id)}
                                      className="rounded border-border accent-primary"
                                    />
                                    <span className="truncate">
                                      <strong className="text-main">{st.full_name}</strong>{" "}
                                      <span className="font-mono text-muted">
                                        {st.user_code ? `(${st.user_code})` : ""}
                                      </span>
                                    </span>
                                  </span>
                                  <span className="shrink-0 text-muted">
                                    {[st.study_year, st.section].filter(Boolean).join(" · ") || "—"}
                                  </span>
                                </label>
                              );
                            })}
                            {filteredStudents.length === 0 && (
                              <p className="p-3 text-center text-xs text-muted">No matching students.</p>
                            )}
                          </div>
                          <p className="text-[11px] text-muted">{selectedStudentIds.length} selected</p>
                        </div>
                      )}

                      {enrollMode === "codes_csv" && (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-muted">
                              Paste student ID codes or emails (comma or newline separated), or upload a CSV file.
                            </p>
                            <input
                              type="file"
                              accept=".csv,.txt"
                              onChange={handleCsvFile}
                              className="text-xs"
                            />
                          </div>
                          <textarea
                            rows={4}
                            value={csvText}
                            onChange={(e) => setCsvText(e.target.value)}
                            placeholder={"0001/26\n0002/26\nstudent@learnflow.edu"}
                            className="input font-mono text-xs"
                          />
                        </div>
                      )}

                      {(enrollMode === "year" || enrollMode === "year_section") && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block text-xs font-semibold text-muted">
                            Study year
                            <input
                              list="dept-years"
                              value={targetYear}
                              onChange={(e) => setTargetYear(e.target.value)}
                              placeholder="e.g. Year 2"
                              className="input mt-1 text-sm"
                              required
                            />
                            <datalist id="dept-years">
                              {workspace.filters.years.map((y) => (
                                <option key={y} value={y} />
                              ))}
                            </datalist>
                          </label>
                          {enrollMode === "year_section" && (
                            <label className="block text-xs font-semibold text-muted">
                              Section
                              <input
                                list="dept-sections"
                                value={targetSection}
                                onChange={(e) => setTargetSection(e.target.value)}
                                placeholder="e.g. Section A"
                                className="input mt-1 text-sm"
                                required
                              />
                              <datalist id="dept-sections">
                                {workspace.filters.sections.map((s) => (
                                  <option key={s} value={s} />
                                ))}
                              </datalist>
                            </label>
                          )}
                        </div>
                      )}

                      <button type="submit" disabled={enrolling} className="btn text-xs disabled:opacity-60">
                        {enrolling ? "Assigning..." : "Enroll Matching Students"}
                      </button>

                      {enrollSummary && (
                        <div className="rounded-xl border border-border bg-surface p-3 text-xs space-y-1">
                          <p className="font-semibold text-main">
                            Enrolled: {enrollSummary.enrolled} &middot; Already enrolled:{" "}
                            {enrollSummary.already_enrolled} &middot; Skipped: {enrollSummary.skipped}
                          </p>
                          {enrollSummary.errors.length > 0 && (
                            <ul className="list-disc pl-4 text-danger space-y-0.5">
                              {enrollSummary.errors.slice(0, 8).map((line, i) => (
                                <li key={i}>{line}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </form>

                    {/* Enrolled Roster with Remove */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-muted">
                        Enrolled Roster ({progressData?.students.length ?? 0})
                      </p>
                      <div className="max-h-72 overflow-y-auto rounded-xl border border-border divide-y divide-border/50">
                        {(progressData?.students ?? []).map((st) => (
                          <div key={st.student_id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                            <div className="min-w-0">
                              <p className="font-semibold text-main truncate">
                                {st.full_name}{" "}
                                <span className="font-mono text-muted">
                                  {st.user_code ? `(${st.user_code})` : ""}
                                </span>
                              </p>
                              <p className="text-muted">
                                {[st.study_year, st.section, st.email].filter(Boolean).join(" · ")}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleRemoveStudent(st.student_id)}
                              className="text-xs font-semibold text-danger hover:underline shrink-0"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                        {!loadingProgress && (progressData?.students.length ?? 0) === 0 && (
                          <p className="p-4 text-center text-xs text-muted">No students assigned yet.</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Read-Only Progress Tab */}
                {activeTab === "progress" && (
                  <div className="space-y-4">
                    {loadingProgress ? (
                      <p className="py-6 text-center text-sm text-muted">Loading progress...</p>
                    ) : !progressData || progressData.students.length === 0 ? (
                      <p className="py-6 text-center text-sm text-muted">
                        No enrolled students to report progress for yet.
                      </p>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-border">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-border bg-surface-2/70 uppercase tracking-wider text-muted">
                              <th className="px-3 py-2.5">Student</th>
                              <th className="px-3 py-2.5">Lessons</th>
                              <th className="px-3 py-2.5">Assignments</th>
                              <th className="px-3 py-2.5 text-right">Average</th>
                              <th className="px-3 py-2.5 text-right">Last Activity</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {progressData.students.map((st) => (
                              <tr key={st.student_id} className="hover:bg-surface-2/40">
                                <td className="px-3 py-2.5">
                                  <p className="font-semibold text-main">{st.full_name}</p>
                                  <p className="font-mono text-[11px] text-muted">
                                    {[st.user_code, st.study_year, st.section].filter(Boolean).join(" · ") || st.email || "—"}
                                  </p>
                                </td>
                                <td className="px-3 py-2.5 min-w-[140px]">
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <span className="text-muted">
                                      {st.completed_lessons} / {st.total_lessons}
                                    </span>
                                    <span className="font-semibold text-main">{st.progress_percent}%</span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                                    <div
                                      className="h-full rounded-full bg-primary"
                                      style={{ width: `${st.progress_percent}%` }}
                                    />
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-muted">
                                  {st.submitted_count} / {st.total_assignments}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-main">
                                  {st.average_percent !== null ? `${st.average_percent}%` : "N/A"}
                                </td>
                                <td className="px-3 py-2.5 text-right text-muted whitespace-nowrap">
                                  {formatDateTime(st.last_activity_at)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </GlowCard>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
