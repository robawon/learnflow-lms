import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import GradebookCsvExport from "@/components/lms/GradebookCsvExport";
import StudyAdherenceCard from "@/components/lms/StudyAdherenceCard";
import PageHeader from "@/components/ui/PageHeader";
import StatusBadge from "@/components/ui/StatusBadge";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { CourseGradebook, StudyAdherenceSummary } from "@/lib/types";

// Instructor course gradebook page: matrix of enrolled students, lesson progress, assignment scores, and averages.
export default async function InstructorCourseGradebook({
  params,
}: {
  params: { id: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let gradebook: CourseGradebook;
  try {
    gradebook = await serverApiFetch<CourseGradebook>(`/courses/${params.id}/gradebook`, { token });
    } catch {
  
    notFound();
  }

  const adherence = await serverApiFetch<StudyAdherenceSummary>(
    `/courses/${params.id}/study-adherence`,
    { token }
  ).catch(() => null);

  const averages = gradebook.students
    .map((s) => s.average_percent)
    .filter((v): v is number => v !== null);
  const classAverage =
    averages.length > 0
      ? Math.round((averages.reduce((a, b) => a + b, 0) / averages.length) * 10) / 10
      : null;

  const avgLessonPct =
    gradebook.students.length > 0 && gradebook.total_lessons > 0
      ? Math.round(
          gradebook.students.reduce(
            (sum, s) => sum + (s.completed_lessons / s.total_lessons) * 100,
            0
          ) / gradebook.students.length
        )
      : null;

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/instructor/courses/${gradebook.course.id}`}
          className="text-sm font-semibold text-primary hover:underline"
        >
          &larr; Back to {gradebook.course.title}
        </Link>
        <Link
          href={`/instructor/courses/${gradebook.course.id}/assignments`}
          className="btn-ghost text-sm"
        >
          Manage Assignments &rarr;
        </Link>
      </div>

      <PageHeader
        title={`Gradebook & Progress · ${gradebook.course.title}`}
        subtitle={`${gradebook.students.length} assigned student(s) · ${gradebook.assignments.length} assignment(s) · ${gradebook.total_lessons} lesson(s)`}
        action={
          <div className="flex flex-wrap gap-3">
            <GradebookCsvExport gradebook={gradebook} />
            {avgLessonPct !== null && (
              <div className="rounded-2xl border border-border bg-surface-2 px-4 py-2 text-right">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Avg Completion</p>
                <p className="font-serif text-2xl font-extrabold text-main">{avgLessonPct}%</p>
              </div>
            )}
            {classAverage !== null && (
              <div className="rounded-2xl border border-primary/20 bg-primary-subtle px-4 py-2 text-right">
                <p className="text-[11px] font-bold uppercase tracking-wider text-primary">Class Average</p>
                <p className="font-serif text-2xl font-extrabold text-main">{classAverage}%</p>
              </div>
            )}
          </div>
        }
      />

      <StudyAdherenceCard adherence={adherence} heading="Course Study Plan Adherence" />

      {gradebook.students.length > 0 ? (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-2/70 text-xs uppercase tracking-wider text-muted">
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3 min-w-[150px]">Lessons Progress</th>
                <th className="px-4 py-3">Submitted</th>
                {gradebook.assignments.map((a) => (
                  <th key={a.id} className="px-4 py-3 min-w-[140px]">
                    <Link
                      href={`/instructor/assignments/${a.id}`}
                      className="text-primary hover:underline"
                    >
                      {a.title}
                    </Link>
                    <p className="text-[10px] font-normal text-muted">Max {a.max_score ?? 100}</p>
                  </th>
                ))}
                <th className="px-4 py-3 text-right">Average</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {gradebook.students.map((st) => {
                const lessonPct =
                  st.total_lessons > 0
                    ? Math.round((st.completed_lessons / st.total_lessons) * 100)
                    : 0;
                const submittedCount =
                  st.submitted_count ?? Object.keys(st.submissions).length;
                return (
                  <tr key={st.student_id} className="hover:bg-surface-2/40">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-main">{st.full_name}</p>
                      <p className="text-xs text-muted">
                        {[st.user_code, st.study_year, st.section].filter(Boolean).join(" · ") ||
                          st.email ||
                          "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-muted">
                          {st.completed_lessons} / {st.total_lessons}
                        </span>
                        <span className="font-semibold text-main">{lessonPct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${lessonPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">
                      {submittedCount} / {gradebook.assignments.length}
                    </td>
                    {gradebook.assignments.map((a) => {
                      const sub = st.submissions[a.id];
                      return (
                        <td key={a.id} className="px-4 py-3">
                          {!sub ? (
                            <span className="text-xs text-muted">—</span>
                          ) : sub.score !== null ? (
                            <Link
                              href={`/instructor/assignments/${a.id}`}
                              className="inline-flex items-center gap-1.5 font-semibold text-success hover:underline"
                            >
                              <span>
                                {sub.score} / {a.max_score ?? 100}
                              </span>
                            </Link>
                          ) : (
                            <Link href={`/instructor/assignments/${a.id}`}>
                              <StatusBadge status="submitted" size="sm" />
                            </Link>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-serif font-bold text-main">
                      {st.average_percent !== null ? `${st.average_percent}%` : "N/A"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card text-center py-8 text-muted">
          No active or completed students in this course yet.
        </div>
      )}
    </div>
  );
}
