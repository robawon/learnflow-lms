import type { CourseGradebook } from "@/lib/types";

export type GradebookCompletionFilter = "all" | "completed" | "incomplete" | "missing" | "ungraded";

export type AssignmentCellStatus = "graded" | "ungraded" | "missing" | "not_submitted";

export type GradebookStudent = CourseGradebook["students"][number];
export type GradebookAssignment = CourseGradebook["assignments"][number];
export type GradebookSubmission = GradebookStudent["submissions"][string];

export interface GradebookFilterState {
  q: string;
  year: string;
  section: string;
  completion: GradebookCompletionFilter;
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

export const UNASSIGNED_FILTER_VALUE = "__unassigned__";

// Neutralizes CSV formula injection for Excel, LibreOffice, and Google Sheets
// and escapes commas, double quotes, and newlines per RFC 4180.
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]|^\s+[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

// Classifies an individual assignment submission cell without conflating missing and ungraded work.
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

// Computes student-level completion and grading metrics from gradebook data without mutating it.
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

// Filters gradebook students by search term, academic year, section, and completion status.
// Never mutates the original array.
export function filterGradebookStudents(
  students: GradebookStudent[],
  assignments: GradebookAssignment[],
  filters: GradebookFilterState,
  nowMs: number = Date.now()
): GradebookStudent[] {
  const query = filters.q.trim().toLowerCase();
  const yearFilter = filters.year.trim();
  const sectionFilter = filters.section.trim();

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
      if (yearFilter === UNASSIGNED_FILTER_VALUE) {
        if (studentYear !== "") return false;
      } else if (studentYear.toLowerCase() !== yearFilter.toLowerCase()) {
        return false;
      }
    }

    if (sectionFilter && sectionFilter !== "all") {
      const studentSection = (st.section ?? "").trim();
      if (sectionFilter === UNASSIGNED_FILTER_VALUE) {
        if (studentSection !== "") return false;
      } else if (studentSection.toLowerCase() !== sectionFilter.toLowerCase()) {
        return false;
      }
    }

    if (filters.completion !== "all") {
      const summary = getStudentGradebookSummary(st, assignments, nowMs);
      if (filters.completion === "completed" && !summary.isCompleted) return false;
      if (filters.completion === "incomplete" && summary.isCompleted) return false;
      if (filters.completion === "missing" && summary.missingCount === 0) return false;
      if (filters.completion === "ungraded" && summary.ungradedCount === 0) return false;
    }

    return true;
  });
}

// Extracts unique sorted academic years and sections from the enrolled student roster.
export function getGradebookFilterOptions(students: GradebookStudent[]): {
  years: string[];
  sections: string[];
  hasUnassignedYear: boolean;
  hasUnassignedSection: boolean;
} {
  const years = new Set<string>();
  const sections = new Set<string>();
  let hasUnassignedYear = false;
  let hasUnassignedSection = false;

  for (const st of students) {
    const year = (st.study_year ?? "").trim();
    if (year) {
      years.add(year);
    } else {
      hasUnassignedYear = true;
    }

    const section = (st.section ?? "").trim();
    if (section) {
      sections.add(section);
    } else {
      hasUnassignedSection = true;
    }
  }

  return {
    years: Array.from(years).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    sections: Array.from(sections).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    hasUnassignedYear,
    hasUnassignedSection,
  };
}

// Formats a safe filename slug matching the backend quiz/gradebook CSV export convention.
export function getGradebookCsvFilename(courseTitle: string): string {
  const safeSlug =
    String(courseTitle ?? "course")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "course";
  return `${safeSlug}-gradebook.csv`;
}
