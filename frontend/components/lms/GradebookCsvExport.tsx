"use client";

import type { CourseGradebook } from "@/lib/types";

function csvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export default function GradebookCsvExport({
  gradebook,
}: {
  gradebook: CourseGradebook;
}) {
  function handleDownload() {
    const header = [
      "Student Name",
      "Student ID",
      "Lessons Completed",
      "Submitted",
      ...gradebook.assignments.map((assignment) => assignment.title),
      "Average",
    ];

    const rows = gradebook.students.map((student) => {
      const submittedCount =
        student.submitted_count ?? Object.keys(student.submissions).length;

      return [
        student.full_name,
        student.user_code,
        `${student.completed_lessons} / ${student.total_lessons}`,
        `${submittedCount} / ${gradebook.assignments.length}`,
        ...gradebook.assignments.map((assignment) => {
          const submission = student.submissions[assignment.id];
          if (!submission) return "";
          if (submission.score !== null) {
            return `${submission.score} / ${assignment.max_score ?? 100}`;
          }
          return "Submitted";
        }),
        student.average_percent !== null
          ? `${student.average_percent}%`
          : "N/A",
      ];
    });

    const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
    const blob = new Blob(["\ufeff", lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const filename =
      gradebook.course.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "course";

    anchor.href = url;
    anchor.download = `${filename}-gradebook.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <button
      type="button"
      className="btn-ghost text-sm"
      onClick={handleDownload}
      disabled={gradebook.students.length === 0}
    >
      Download CSV
    </button>
  );
}
