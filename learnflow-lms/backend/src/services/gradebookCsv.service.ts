// Pure helpers for gradebook filtering, submission status classification, and formula-safe CSV export.

export type GradebookCompletionFilter = "all" | "completed" | "incomplete" | "missing" | "ungraded";

export type AssignmentCellStatus = "graded" | "ungraded" | "missing" | "not_submitted";

export interface GradebookSubmission {
  id: string;
  score: number | null;
  submitted_at: string;
  graded_at: string | null;
}

export interface GradebookAssignment {
  id: string;
  title: string;
  due_at: string | null;
  max_score: number | null;
}

export interface GradebookStudent {
  student_id: string;
  full_name: string;
  email: string | null;
  user_code?: string | null;
  study_year?: string | null;
  section?: string | null;
  enrollment_status: string;
  completed_lessons: number;
  total_lessons: number;
  submitted_count?: number;
  average_percent: number | null;
  submissions: Record<string, GradebookSubmission>;
}

export interface GradebookPayload {
  course: {
    id: string;
    title: string;
    status: string;
  };
  total_lessons: number;
  assignments: GradebookAssignment[];
  students: GradebookStudent[];
}

export interface GradebookFilterOptions {
  q?: string;
  year?: string;
  section?: string;
  completion?: GradebookCompletionFilter;
}

export interface StudentGradebookSummary {
  submittedCount: number;
  gradedCount: number;
  ungradedCount: number;
  missingCount: number;
  pastDueMissingCount: number;
  upcomingUnsubmittedCount: number;
  lessonPct: number;
  isCompleted: boolean;
  completionStatus: "Completed" | "Pending Grading" | "Incomplete";
  gradingStatus: string;
}

// Neutralizes CSV formula injection for Excel, LibreOffice, and Google Sheets
// and quotes RFC 4180 special characters (commas, quotes, CR/LF).
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]|^\s+[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

// Classifies a single student's submission state for an assignment.
export function getAssignmentCellStatus(
  submission: GradebookSubmission | undefined,
  assignment: GradebookAssignment,
  nowMs: number = Date.now()
): AssignmentCellStatus {
  if (!submission) {
    if (!assignment.due_at) return "missing";
    const dueMs = new Date(assignment.due_at).getTime();
    if (Number.isNaN(dueMs) || dueMs <= nowMs) return "missing";
    return "not_submitted";
  }
  return submission.score !== null ? "graded" : "ungraded";
}

// Computes derived submission, grading, and completion metrics without mutating student records.
export function getStudentGradebookSummary(
  student: GradebookStudent,
  assignments: GradebookAssignment[],
  nowMs: number = Date.now()
): StudentGradebookSummary {
  let gradedCount = 0;
  let ungradedCount = 0;
  let pastDueMissingCount = 0;
  let upcomingUnsubmittedCount = 0;

  for (const assignment of assignments) {
    const status = getAssignmentCellStatus(student.submissions[assignment.id], assignment, nowMs);
    if (status === "graded") {
      gradedCount += 1;
    } else if (status === "ungraded") {
      ungradedCount += 1;
    } else if (status === "missing") {
      pastDueMissingCount += 1;
    } else {
      upcomingUnsubmittedCount += 1;
    }
  }

  const submittedCount = gradedCount + ungradedCount;
  const missingCount = pastDueMissingCount + upcomingUnsubmittedCount;
  const totalAssignments = assignments.length;
  const lessonPct =
    student.total_lessons > 0
      ? Math.round((student.completed_lessons / student.total_lessons) * 100)
      : 0;

  const isCompleted =
    totalAssignments > 0
      ? submittedCount === totalAssignments && ungradedCount === 0
      : student.total_lessons > 0 && student.completed_lessons >= student.total_lessons;

  let completionStatus: "Completed" | "Pending Grading" | "Incomplete";
  if (isCompleted) {
    completionStatus = "Completed";
  } else if (totalAssignments > 0 && submittedCount === totalAssignments && ungradedCount > 0) {
    completionStatus = "Pending Grading";
  } else {
    completionStatus = "Incomplete";
  }

  let gradingStatus: string;
  if (totalAssignments === 0) {
    gradingStatus = "No Assignments";
  } else if (missingCount > 0 && ungradedCount > 0) {
    gradingStatus = `${missingCount} Missing, ${ungradedCount} Ungraded`;
  } else if (missingCount > 0) {
    gradingStatus = `${missingCount} Missing`;
  } else if (ungradedCount > 0) {
    gradingStatus = `${ungradedCount} Ungraded`;
  } else {
    gradingStatus = "All Graded";
  }

  return {
    submittedCount,
    gradedCount,
    ungradedCount,
    missingCount,
    pastDueMissingCount,
    upcomingUnsubmittedCount,
    lessonPct,
    isCompleted,
    completionStatus,
    gradingStatus,
  };
}

// Filters gradebook students by search query, academic year, section, and completion state.
// Always returns a new array and never mutates the input data.
export function filterGradebookStudents(
  students: GradebookStudent[],
  assignments: GradebookAssignment[],
  filters: GradebookFilterOptions = {},
  nowMs: number = Date.now()
): GradebookStudent[] {
  const query = (filters.q ?? "").trim().toLowerCase();
  const yearFilter = (filters.year ?? "").trim();
  const sectionFilter = (filters.section ?? "").trim();
  const completion = filters.completion ?? "all";

  return students.filter((st) => {
    if (query) {
      const haystack = [st.full_name, st.user_code, st.student_id, st.email]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    if (yearFilter && yearFilter !== "all") {
      const studentYear = (st.study_year ?? "").trim();
      if (yearFilter === "__unassigned__") {
        if (studentYear !== "") return false;
      } else if (studentYear.toLowerCase() !== yearFilter.toLowerCase()) {
        return false;
      }
    }

    if (sectionFilter && sectionFilter !== "all") {
      const studentSection = (st.section ?? "").trim();
      if (sectionFilter === "__unassigned__") {
        if (studentSection !== "") return false;
      } else if (studentSection.toLowerCase() !== sectionFilter.toLowerCase()) {
        return false;
      }
    }

    if (completion !== "all") {
      const summary = getStudentGradebookSummary(st, assignments, nowMs);
      if (completion === "completed" && !summary.isCompleted) return false;
      if (completion === "incomplete" && summary.isCompleted) return false;
      if (completion === "missing" && summary.missingCount === 0) return false;
      if (completion === "ungraded" && summary.ungradedCount === 0) return false;
    }

    return true;
  });
}

// Builds a formula-safe RFC 4180 CSV export for the filtered gradebook rows.
export function buildGradebookCsv(
  gradebook: GradebookPayload,
  filters: GradebookFilterOptions = {},
  nowMs: number = Date.now()
): { filename: string; csv: string; rowCount: number } {
  const filteredStudents = filterGradebookStudents(
    gradebook.students,
    gradebook.assignments,
    filters,
    nowMs
  );

  const headers: string[] = [
    "Student ID",
    "Student Name",
    "Email",
    "Academic Year",
    "Section",
    "Lessons Completed",
    "Lesson Progress (%)",
    "Submitted Assignments",
  ];

  for (const assignment of gradebook.assignments) {
    const maxScore = assignment.max_score ?? 100;
    headers.push(`${assignment.title} (Score / ${maxScore})`);
    headers.push(`${assignment.title} Status`);
  }

  headers.push("Total Grade (%)", "Completion Status", "Missing / Grading Status");

  const lines: string[] = [headers.map(escapeCsvCell).join(",")];

  for (const st of filteredStudents) {
    const summary = getStudentGradebookSummary(st, gradebook.assignments, nowMs);
    const row: unknown[] = [
      st.user_code || st.student_id,
      st.full_name,
      st.email ?? "",
      st.study_year ?? "",
      st.section ?? "",
      `${st.completed_lessons} / ${st.total_lessons}`,
      summary.lessonPct,
      `${summary.submittedCount} / ${gradebook.assignments.length}`,
    ];

    for (const assignment of gradebook.assignments) {
      const sub = st.submissions[assignment.id];
      const status = getAssignmentCellStatus(sub, assignment, nowMs);
      if (status === "graded" && sub) {
        row.push(sub.score);
        row.push("Graded");
      } else if (status === "ungraded") {
        row.push("Ungraded");
        row.push("Ungraded");
      } else if (status === "missing") {
        row.push("Missing");
        row.push("Missing");
      } else {
        row.push("Not Submitted");
        row.push("Not Submitted");
      }
    }

    row.push(
      st.average_percent !== null ? st.average_percent : "N/A",
      summary.completionStatus,
      summary.gradingStatus
    );

    lines.push(row.map(escapeCsvCell).join(","));
  }

  const safeSlug =
    String(gradebook.course.title ?? "course")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "course";

  return {
    filename: `${safeSlug}-gradebook.csv`,
    csv: lines.join("\r\n"),
    rowCount: filteredStudents.length,
  };
}
