"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import StatusBadge from "@/components/ui/StatusBadge";
import { getApiBase } from "@/lib/api/client";
import {
  UNASSIGNED_FILTER_VALUE,
  filterGradebookStudents,
  getAssignmentCellStatus,
  getGradebookCsvFilename,
  getGradebookFilterOptions,
  getStudentGradebookSummary,
  type GradebookCompletionFilter,
} from "@/lib/gradebook";
import { createClient } from "@/lib/supabase/client";
import type { CourseGradebook } from "@/lib/types";

function formatShortDueDate(dueAt: string | null): string | null {
  if (!dueAt) return null;
  const date = new Date(dueAt);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// Interactive instructor gradebook matrix with search, filters, missing/ungraded highlights, and formula-safe CSV export.
export default function GradebookClient({ gradebook }: { gradebook: CourseGradebook }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [yearFilter, setYearFilter] = useState("all");
  const [sectionFilter, setSectionFilter] = useState("all");
  const [completionFilter, setCompletionFilter] = useState<GradebookCompletionFilter>("all");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const filterOptions = useMemo(
    () => getGradebookFilterOptions(gradebook.students),
    [gradebook.students]
  );

  // Snapshot current time once per mount/gradebook change so status badges remain stable across filter clicks.
  const referenceNowMs = useMemo(() => Date.now(), [gradebook]);

  const filteredStudents = useMemo(
    () =>
      filterGradebookStudents(
        gradebook.students,
        gradebook.assignments,
        {
          q: searchQuery,
          year: yearFilter,
          section: sectionFilter,
          completion: completionFilter,
        },
        referenceNowMs
      ),
    [gradebook.students, gradebook.assignments, searchQuery, yearFilter, sectionFilter, completionFilter, referenceNowMs]
  );

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    yearFilter !== "all" ||
    sectionFilter !== "all" ||
    completionFilter !== "all";

  // Precompute summaries for filtered rows (avoids recalculating per cell and drives KPI counts).
  const studentSummaries = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getStudentGradebookSummary>>();
    for (const st of filteredStudents) {
      map.set(st.student_id, getStudentGradebookSummary(st, gradebook.assignments, referenceNowMs));
    }
    return map;
  }, [filteredStudents, gradebook.assignments, referenceNowMs]);

  const totals = useMemo(() => {
    let missingCells = 0;
    let ungradedCells = 0;
    for (const st of filteredStudents) {
      const summary = studentSummaries.get(st.student_id);
      if (summary) {
        missingCells += summary.pastDueMissingCount;
        ungradedCells += summary.ungradedCount;
      }
    }
    const averages = filteredStudents
      .map((s) => s.average_percent)
      .filter((v): v is number => v !== null);
    const classAverage =
      averages.length > 0
        ? Math.round((averages.reduce((a, b) => a + b, 0) / averages.length) * 10) / 10
        : null;
    const avgLessonPct =
      filteredStudents.length > 0 && gradebook.total_lessons > 0
        ? Math.round(
            filteredStudents.reduce(
              (sum, s) => sum + (s.total_lessons > 0 ? (s.completed_lessons / s.total_lessons) * 100 : 0),
              0
            ) / filteredStudents.length
          )
        : null;

    return { missingCells, ungradedCells, classAverage, avgLessonPct };
  }, [filteredStudents, studentSummaries, gradebook.total_lessons]);

  function resetFilters() {
    setSearchQuery("");
    setYearFilter("all");
    setSectionFilter("all");
    setCompletionFilter("all");
    setExportError(null);
    setExportMessage(null);
  }

  // Calls the authenticated backend endpoint so CSV generation matches quiz export security and authorization rules.
  async function handleExportCsv() {
    if (exporting || filteredStudents.length === 0) return;
    setExporting(true);
    setExportError(null);
    setExportMessage(null);

    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (yearFilter !== "all") params.set("year", yearFilter);
      if (sectionFilter !== "all") params.set("section", sectionFilter);
      if (completionFilter !== "all") params.set("completion", completionFilter);

      const queryString = params.toString();
      const {
        data: { session },
      } = await createClient().auth.getSession();
      const token = session?.access_token;

      const res = await fetch(
        `${getApiBase()}/courses/${gradebook.course.id}/gradebook/export-csv${queryString ? `?${queryString}` : ""}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );

      if (!res.ok) {
        const errorBody = await res.json().catch(() => null);
        throw new Error(errorBody?.error?.message || errorBody?.message || "Could not export gradebook CSV");
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filenameMatch = disposition.match(/filename="([^"]+)"/i);
      const filename = filenameMatch?.[1] || getGradebookCsvFilename(gradebook.course.title);

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setExportMessage(
        `Exported ${filteredStudents.length} student${filteredStudents.length === 1 ? "" : "s"} to ${filename}.`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Could not export gradebook CSV");
    } finally {
      setExporting(false);
    }
  }

  if (gradebook.students.length === 0) {
    return (
      <div className="card text-center py-8 text-muted">
        No active or completed students in this course yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Live summary strip reflecting currently visible students */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-border bg-surface px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Showing Students</p>
          <p className="font-serif text-xl font-extrabold text-main">
            {filteredStudents.length}
            {hasActiveFilters && (
              <span className="ml-1.5 font-sans text-xs font-medium text-muted">
                of {gradebook.students.length}
              </span>
            )}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Avg Completion</p>
          <p className="font-serif text-xl font-extrabold text-main">
            {totals.avgLessonPct !== null ? `${totals.avgLessonPct}%` : "N/A"}
          </p>
        </div>
        <div className="rounded-2xl border border-danger/25 bg-danger-subtle/40 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-danger">Missing Submissions</p>
          <p className="font-serif text-xl font-extrabold text-danger">{totals.missingCells}</p>
        </div>
        <div className="rounded-2xl border border-warning/25 bg-warning-subtle/40 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-warning">Ungraded Work</p>
          <p className="font-serif text-xl font-extrabold text-warning">{totals.ungradedCells}</p>
        </div>
      </div>

      {/* Search, filters, and CSV export toolbar */}
      <div className="card space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block sm:col-span-2 lg:col-span-1">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-muted">
                Search Students
              </span>
              <div className="relative">
                <svg
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Name, student ID, or email..."
                  className="input pl-9"
                  aria-label="Search students by name, student ID, or email"
                />
              </div>
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-muted">
                Academic Year
              </span>
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="input"
                aria-label="Filter by academic year"
              >
                <option value="all">All Years</option>
                {filterOptions.years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
                {filterOptions.hasUnassignedYear && (
                  <option value={UNASSIGNED_FILTER_VALUE}>Unassigned</option>
                )}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-muted">
                Section
              </span>
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="input"
                aria-label="Filter by section"
              >
                <option value="all">All Sections</option>
                {filterOptions.sections.map((section) => (
                  <option key={section} value={section}>
                    {section}
                  </option>
                ))}
                {filterOptions.hasUnassignedSection && (
                  <option value={UNASSIGNED_FILTER_VALUE}>Unassigned</option>
                )}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-muted">
                Completion Status
              </span>
              <select
                value={completionFilter}
                onChange={(e) => setCompletionFilter(e.target.value as GradebookCompletionFilter)}
                className="input"
                aria-label="Filter by completion status"
              >
                <option value="all">All Students</option>
                <option value="completed">Completed Submissions</option>
                <option value="incomplete">Incomplete Submissions</option>
                <option value="missing">Missing Submissions</option>
                <option value="ungraded">Ungraded Submissions</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            {hasActiveFilters && (
              <button type="button" onClick={resetFilters} className="btn-ghost text-sm">
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting || filteredStudents.length === 0}
              className="btn text-sm whitespace-nowrap"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" x2="12" y1="15" y2="3" />
              </svg>
              <span>{exporting ? "Exporting..." : "Export Gradebook CSV"}</span>
            </button>
          </div>
        </div>

        {/* Status legend & export feedback */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-success" />
              Graded
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-warning" />
              Ungraded (submitted)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-danger" />
              Missing (past due)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-muted/50" />
              Not submitted (upcoming)
            </span>
          </div>
          {totals.classAverage !== null && hasActiveFilters && (
            <span className="font-semibold text-main">
              Filtered Avg: <span className="text-primary">{totals.classAverage}%</span>
            </span>
          )}
        </div>

        {exportError && (
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger-subtle px-3 py-2 text-xs font-medium text-danger"
          >
            {exportError}
          </div>
        )}
        {exportMessage && !exportError && (
          <div
            role="status"
            className="rounded-xl border border-success/30 bg-success-subtle px-3 py-2 text-xs font-medium text-success"
          >
            {exportMessage}
          </div>
        )}
      </div>

      {/* Gradebook matrix or filtered empty state */}
      {filteredStudents.length > 0 ? (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-2/70 text-xs uppercase tracking-wider text-muted">
                <th className="sticky left-0 z-10 min-w-[210px] bg-surface-2/95 px-4 py-3 backdrop-blur-sm">
                  Student
                </th>
                <th className="min-w-[150px] px-4 py-3">Lessons Progress</th>
                <th className="px-4 py-3 whitespace-nowrap">Submitted</th>
                {gradebook.assignments.map((a) => {
                  const dueLabel = formatShortDueDate(a.due_at);
                  return (
                    <th key={a.id} className="min-w-[155px] px-4 py-3">
                      <Link
                        href={`/instructor/assignments/${a.id}`}
                        className="text-primary hover:underline"
                      >
                        {a.title}
                      </Link>
                      <p className="text-[10px] font-normal text-muted">
                        Max {a.max_score ?? 100}
                        {dueLabel ? ` · Due ${dueLabel}` : ""}
                      </p>
                    </th>
                  );
                })}
                <th className="px-4 py-3 text-right whitespace-nowrap">Average</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filteredStudents.map((st) => {
                const summary =
                  studentSummaries.get(st.student_id) ??
                  getStudentGradebookSummary(st, gradebook.assignments, referenceNowMs);
                const rowAccent =
                  summary.pastDueMissingCount > 0
                    ? "border-l-4 border-l-danger"
                    : summary.ungradedCount > 0
                      ? "border-l-4 border-l-warning"
                      : "border-l-4 border-l-transparent";

                return (
                  <tr key={st.student_id} className="hover:bg-surface-2/40">
                    <td
                      className={`sticky left-0 z-10 bg-surface px-4 py-3 align-top ${rowAccent}`}
                    >
                      <p className="font-semibold text-main">{st.full_name}</p>
                      <p className="text-xs text-muted">
                        {[st.user_code, st.study_year, st.section].filter(Boolean).join(" · ") || "—"}
                      </p>
                      {st.email && (
                        <p className="truncate text-[11px] text-muted/80 max-w-[220px]" title={st.email}>
                          {st.email}
                        </p>
                      )}
                      {(summary.pastDueMissingCount > 0 || summary.ungradedCount > 0) && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {summary.pastDueMissingCount > 0 && (
                            <span className="inline-flex items-center rounded-full border border-danger/30 bg-danger-subtle px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-danger">
                              {summary.pastDueMissingCount} missing
                            </span>
                          )}
                          {summary.ungradedCount > 0 && (
                            <span className="inline-flex items-center rounded-full border border-warning/30 bg-warning-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning">
                              {summary.ungradedCount} ungraded
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs align-middle">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-muted">
                          {st.completed_lessons} / {st.total_lessons}
                        </span>
                        <span className="font-semibold text-main">{summary.lessonPct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${summary.lessonPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted whitespace-nowrap align-middle">
                      <span className="font-semibold text-main">
                        {summary.submittedCount} / {gradebook.assignments.length}
                      </span>
                    </td>
                    {gradebook.assignments.map((a) => {
                      const sub = st.submissions[a.id];
                      const cellStatus = getAssignmentCellStatus(sub, a, referenceNowMs);

                      if (cellStatus === "graded" && sub) {
                        return (
                          <td key={a.id} className="px-4 py-3 align-middle">
                            <Link
                              href={`/instructor/assignments/${a.id}`}
                              className="inline-flex items-center gap-1.5 font-semibold text-success hover:underline"
                            >
                              <span>
                                {sub.score} / {a.max_score ?? 100}
                              </span>
                            </Link>
                          </td>
                        );
                      }

                      if (cellStatus === "ungraded") {
                        return (
                          <td
                            key={a.id}
                            className="bg-warning-subtle/35 px-4 py-3 align-middle"
                            title="Submitted — awaiting instructor grading"
                          >
                            <Link href={`/instructor/assignments/${a.id}`} className="inline-flex">
                              <StatusBadge status="ungraded" size="sm" />
                            </Link>
                          </td>
                        );
                      }

                      if (cellStatus === "missing") {
                        return (
                          <td
                            key={a.id}
                            className="bg-danger-subtle/30 px-4 py-3 align-middle"
                            title="No submission recorded (past due)"
                          >
                            <Link href={`/instructor/assignments/${a.id}`} className="inline-flex">
                              <StatusBadge status="missing" size="sm" />
                            </Link>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={a.id}
                          className="px-4 py-3 align-middle"
                          title={`Not submitted yet${a.due_at ? ` (due ${formatShortDueDate(a.due_at)})` : ""}`}
                        >
                          <Link href={`/instructor/assignments/${a.id}`} className="inline-flex">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                              <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />
                              Not Submitted
                            </span>
                          </Link>
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-serif font-bold text-main align-middle">
                      {st.average_percent !== null ? `${st.average_percent}%` : "N/A"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card space-y-3 py-10 text-center">
          <p className="font-serif text-lg font-semibold text-main">
            No students match your current filters
          </p>
          <p className="text-sm text-muted">
            Try adjusting your search query, academic year, section, or completion status filter.
          </p>
          <div>
            <button type="button" onClick={resetFilters} className="btn-ghost text-sm">
              Clear Filters
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
