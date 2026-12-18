import Link from "next/link";
import { redirect } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import StatusBadge from "@/components/ui/StatusBadge";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { StudentGradesResponse } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Student grades transcript page: displays per-course averages, lesson completion, and assignment scores.
export default async function StudentGradesPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const grades = await serverApiFetch<StudentGradesResponse>("/me/grades", { token });
  const gradedAverages = grades.courses
    .map((c) => c.average_percent)
    .filter((v): v is number => v !== null);
  const overallAverage =
    gradedAverages.length > 0
      ? Math.round((gradedAverages.reduce((a, b) => a + b, 0) / gradedAverages.length) * 10) / 10
      : null;

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Grades & Progress"
        subtitle="Your academic performance and lesson completion across enrolled courses."
        action={
          overallAverage !== null ? (
            <div className="rounded-2xl border border-primary/20 bg-primary-subtle px-4 py-2 text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-primary">Overall Average</p>
              <p className="font-serif text-2xl font-extrabold text-main">{overallAverage}%</p>
            </div>
          ) : undefined
        }
      />

      <div className="space-y-5">
        {grades.courses.map((course) => {
          const lessonPct =
            course.total_lessons > 0
              ? Math.round((course.completed_lessons / course.total_lessons) * 100)
              : 0;

          return (
            <section key={course.course_id} className="card space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    {course.category ?? "General"}
                  </p>
                  <Link
                    href={`/student/courses/${course.course_id}`}
                    className="font-serif text-xl font-bold text-main hover:text-primary hover:underline"
                  >
                    {course.title}
                  </Link>
                  <p className="text-xs text-muted mt-1">
                    Lessons: {course.completed_lessons} / {course.total_lessons} completed ({lessonPct}%)
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <StatusBadge status={course.enrollment_status} size="sm" />
                  <div className="text-right">
                    <p className="text-[11px] uppercase tracking-wider text-muted">Course Average</p>
                    <p className="font-serif text-lg font-bold text-main">
                      {course.average_percent !== null ? `${course.average_percent}%` : "N/A"}
                    </p>
                  </div>
                </div>
              </div>

              {course.assignments.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs uppercase tracking-wider text-muted">
                        <th className="py-2 pr-4">Assignment</th>
                        <th className="py-2 pr-4">Due</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 pr-4">Score</th>
                        <th className="py-2">Feedback</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {course.assignments.map((a) => {
                        const sub = a.submission;
                        const status = sub
                          ? sub.score !== null
                            ? "graded"
                            : "submitted"
                          : new Date(a.due_at) < new Date()
                          ? "overdue"
                          : "pending";
                        return (
                          <tr key={a.id} className="hover:bg-surface-2/50">
                            <td className="py-2.5 pr-4 font-medium text-main">
                              <Link
                                href={`/student/assignments/${a.id}`}
                                className="hover:text-primary hover:underline"
                              >
                                {a.title}
                              </Link>
                            </td>
                            <td className="py-2.5 pr-4 text-xs text-muted">{formatDateTime(a.due_at)}</td>
                            <td className="py-2.5 pr-4">
                              <StatusBadge status={status} size="sm" />
                            </td>
                            <td className="py-2.5 pr-4 font-semibold text-main">
                              {sub?.score !== null && sub?.score !== undefined
                                ? `${sub.score} / ${a.max_score}`
                                : `— / ${a.max_score}`}
                            </td>
                            <td className="py-2.5 text-xs text-muted max-w-xs">
                              {sub?.feedback ?? "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted">No assignments published in this course yet.</p>
              )}
            </section>
          );
        })}

        {grades.courses.length === 0 && (
          <div className="card text-center py-8 text-muted">
            Enroll in a course to start tracking lessons and grades.
          </div>
        )}
      </div>
    </div>
  );
}
