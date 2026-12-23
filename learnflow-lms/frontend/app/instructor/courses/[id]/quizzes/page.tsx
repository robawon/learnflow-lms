import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import { getServerAccessToken, serverApiFetchRaw } from "@/lib/api/server";
import type { CourseQuizItem, PaginationMeta } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { createQuiz, deleteQuiz, updateQuiz } from "@/modules/lms/actions/quizzes";

interface CourseQuizzesResponse {
  course: { id: string; title: string };
  data: CourseQuizItem[];
  meta: PaginationMeta;
}

// Formats an ISO timestamp for an HTML datetime-local input.
function toDateTimeLocal(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Instructor page for managing quizzes inside a course.
export default async function InstructorCourseQuizzes({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { msg?: string; error?: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let result: CourseQuizzesResponse;
  try {
    result = await serverApiFetchRaw<CourseQuizzesResponse>(
      `/courses/${params.id}/quizzes?page=1&pageSize=50`,
      { token }
    );
  } catch {
    notFound();
  }

  if (!result?.course) notFound();
  const { course, data: quizzes = [] } = result;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={`/instructor/courses/${course.id}`}
            className="text-sm font-medium text-primary hover:underline"
          >
            &larr; Back to {course.title}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-main">Course Quizzes</h1>
        </div>
        <Link href={`/instructor/courses/${course.id}/gradebook`} className="btn-ghost">
          Gradebook &rarr;
        </Link>
      </div>

      <Flash msg={searchParams.msg} error={searchParams.error} />

      <div className="space-y-3">
        {quizzes.map((q) => (
          <div key={q.id} className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-main">{q.title}</h2>
                <p className="text-xs text-muted mt-0.5">
                  {q.question_count} question(s) &middot; Pass {q.pass_score ?? 50}% &middot;{" "}
                  {q.max_attempts ?? 1} attempt(s)
                  {q.duration_min ? ` · ${q.duration_min} min limit` : ""}
                  {q.due_at ? ` · Due ${formatDateTime(q.due_at)}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link href={`/instructor/quizzes/${q.id}`} className="btn-ghost text-xs">
                  Questions &amp; Results
                </Link>
                <form action={deleteQuiz}>
                  <input type="hidden" name="id" value={q.id} />
                  <input type="hidden" name="course_id" value={course.id} />
                  <button type="submit" className="btn-danger text-xs">
                    Delete
                  </button>
                </form>
              </div>
            </div>

            <details className="rounded-xl border border-border/60 bg-surface-2/50 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-primary">
                Edit quiz settings
              </summary>
              <form action={updateQuiz} className="mt-3 space-y-3">
                <input type="hidden" name="id" value={q.id} />
                <input type="hidden" name="course_id" value={course.id} />
                <input name="title" defaultValue={q.title} required className="input" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-muted">
                    Opens at (optional)
                    <input
                      name="opens_at"
                      type="datetime-local"
                      defaultValue={toDateTimeLocal(q.opens_at)}
                      className="input mt-1"
                    />
                  </label>
                  <label className="text-xs font-medium text-muted">
                    Due at (optional)
                    <input
                      name="due_at"
                      type="datetime-local"
                      defaultValue={toDateTimeLocal(q.due_at)}
                      className="input mt-1"
                    />
                  </label>
                  <label className="text-xs font-medium text-muted">
                    Duration (minutes)
                    <input
                      name="duration_min"
                      type="number"
                      min={1}
                      defaultValue={q.duration_min ?? ""}
                      className="input mt-1"
                    />
                  </label>
                  <label className="text-xs font-medium text-muted">
                    Pass score (%)
                    <input
                      name="pass_score"
                      type="number"
                      min={0}
                      max={100}
                      defaultValue={q.pass_score ?? 50}
                      className="input mt-1"
                    />
                  </label>
                  <label className="text-xs font-medium text-muted">
                    Max attempts
                    <input
                      name="max_attempts"
                      type="number"
                      min={1}
                      max={20}
                      defaultValue={q.max_attempts ?? 1}
                      className="input mt-1"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted">
                  <input name="shuffle" type="checkbox" defaultChecked={q.shuffle !== false} />
                  Shuffle question order for students
                </label>
                <button type="submit" className="btn-ghost text-xs">
                  Save settings
                </button>
              </form>
            </details>
          </div>
        ))}
        {quizzes.length === 0 && <p className="text-muted">No quizzes created in this course yet.</p>}
      </div>

      {/* Create new quiz form */}
      <form action={createQuiz} className="card max-w-2xl space-y-4">
        <h2 className="font-semibold text-main">New quiz</h2>
        <input type="hidden" name="course_id" value={course.id} />
        <input name="title" placeholder="Quiz title (e.g. Module 1 Check)" required className="input" />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-main">
            Opens at (optional)
            <input name="opens_at" type="datetime-local" className="input mt-1" />
          </label>
          <label className="text-sm font-medium text-main">
            Due at (optional)
            <input name="due_at" type="datetime-local" className="input mt-1" />
          </label>
          <label className="text-sm font-medium text-main">
            Duration in minutes (optional)
            <input name="duration_min" type="number" min={1} placeholder="e.g. 20" className="input mt-1" />
          </label>
          <label className="text-sm font-medium text-main">
            Pass score (%)
            <input name="pass_score" type="number" min={0} max={100} defaultValue={50} className="input mt-1" />
          </label>
          <label className="text-sm font-medium text-main">
            Max attempts
            <input name="max_attempts" type="number" min={1} max={20} defaultValue={1} className="input mt-1" />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input name="shuffle" type="checkbox" defaultChecked /> Shuffle questions for students
        </label>
        <button type="submit" className="btn">
          Create quiz
        </button>
      </form>
    </div>
  );
}
