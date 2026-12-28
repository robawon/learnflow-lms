import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import GradebookClient from "@/components/lms/GradebookClient";
import StudyAdherenceCard from "@/components/lms/StudyAdherenceCard";
import PageHeader from "@/components/ui/PageHeader";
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

      <GradebookClient gradebook={gradebook} />
    </div>
  );
}
