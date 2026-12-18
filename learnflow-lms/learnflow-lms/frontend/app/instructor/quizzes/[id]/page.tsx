import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import StatusBadge from "@/components/ui/StatusBadge";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import type { QuizAttempt, QuizDetail } from "@/lib/types";
import { formatDateTime, toLocalInputValue } from "@/lib/utils";
import { addQuizQuestion, deleteQuiz, deleteQuizQuestion, updateQuiz } from "@/modules/lms/actions/quizzes";

// Instructor quiz editor: manages quiz settings, multiple-choice questions, and student attempts.
export default async function InstructorQuizEditor({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { msg?: string; error?: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let quiz: QuizDetail;
  try {
    quiz = await serverApiFetch<QuizDetail>(`/quizzes/${params.id}`, { token });
  } catch {
    notFound();
  }

  const attemptsRes = await serverApiFetchPaginated<QuizAttempt>(
    `/quizzes/${params.id}/attempts?page=1&pageSize=30`,
    { token }
  ).catch(() => ({ data: [] as QuizAttempt[] }));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href={`/instructor/courses/${quiz.course_id}/quizzes`}
            className="text-sm font-medium text-primary hover:underline"
          >
            &larr; Back to {quiz.courses?.title ?? "Course"} quizzes
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-main">{quiz.title}</h1>
          <p className="text-sm text-muted">
            Pass score {quiz.pass_score ?? 50}% &middot; {quiz.max_attempts ?? 1} attempt(s)
            {quiz.duration_min ? ` · ${quiz.duration_min} min` : ""}
          </p>
        </div>

        <form action={deleteQuiz}>
          <input type="hidden" name="id" value={quiz.id} />
          <input type="hidden" name="course_id" value={quiz.course_id} />
          <button type="submit" className="btn-danger text-xs">
            Delete quiz
          </button>
        </form>
      </div>

      <Flash msg={searchParams.msg} error={searchParams.error} />

      {/* Edit quiz settings */}
      <details className="card space-y-3">
        <summary className="cursor-pointer text-sm font-semibold text-primary">
          Edit quiz settings
        </summary>
        <form action={updateQuiz} className="mt-3 space-y-3 pt-2 border-t border-border">
          <input type="hidden" name="id" value={quiz.id} />
          <input type="hidden" name="course_id" value={quiz.course_id} />
          <input type="hidden" name="redirect_to" value={`/instructor/quizzes/${quiz.id}`} />

          <label className="block text-sm font-medium text-main">
            Title
            <input name="title" required defaultValue={quiz.title} className="input mt-1" />
          </label>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-sm font-medium text-main">
              Pass score (%)
              <input
                name="pass_score"
                type="number"
                min={0}
                max={100}
                defaultValue={quiz.pass_score ?? 50}
                className="input mt-1"
              />
            </label>
            <label className="block text-sm font-medium text-main">
              Max attempts
              <input
                name="max_attempts"
                type="number"
                min={1}
                max={50}
                defaultValue={quiz.max_attempts ?? 1}
                className="input mt-1"
              />
            </label>
            <label className="block text-sm font-medium text-main">
              Duration (minutes)
              <input
                name="duration_min"
                type="number"
                min={1}
                max={360}
                defaultValue={quiz.duration_min ?? ""}
                placeholder="No limit"
                className="input mt-1"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-main">
              Opens at
              <input
                name="opens_at"
                type="datetime-local"
                defaultValue={quiz.opens_at ? toLocalInputValue(new Date(quiz.opens_at)) : ""}
                className="input mt-1"
              />
            </label>
            <label className="block text-sm font-medium text-main">
              Due at
              <input
                name="due_at"
                type="datetime-local"
                defaultValue={quiz.due_at ? toLocalInputValue(new Date(quiz.due_at)) : ""}
                className="input mt-1"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-sm text-main">
            <input type="checkbox" name="shuffle" defaultChecked={Boolean(quiz.shuffle)} />
            Shuffle question order for students
          </label>

          <button type="submit" className="btn-ghost text-sm">
            Save quiz settings
          </button>
        </form>
      </details>

      {/* Existing questions */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-main">
          Questions ({quiz.questions.length})
        </h2>

        {quiz.questions.map((q, idx) => (
          <div key={q.id} className="card space-y-3">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-medium text-main">
                {idx + 1}. {q.prompt}
              </h3>
              <form action={deleteQuizQuestion}>
                <input type="hidden" name="id" value={q.id} />
                <input type="hidden" name="quiz_id" value={quiz.id} />
                <button type="submit" className="btn-danger text-xs">
                  Delete
                </button>
              </form>
            </div>
            <ul className="space-y-1.5 text-sm">
              {q.options.map((opt) => (
                <li
                  key={opt.id}
                  className={`rounded-lg border px-3 py-2 flex items-center justify-between ${
                    opt.is_correct
                      ? "border-success/40 bg-success-subtle/40 text-main font-medium"
                      : "border-border bg-surface-2/40 text-muted"
                  }`}
                >
                  <span>{opt.label}</span>
                  {opt.is_correct && (
                    <span className="text-xs font-bold text-success uppercase tracking-wider">
                      Correct
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}

        {quiz.questions.length === 0 && (
          <p className="text-muted">No questions added yet. Add your first question below.</p>
        )}
      </section>

      {/* Add new question form */}
      <form action={addQuizQuestion} className="card max-w-2xl space-y-4">
        <h2 className="font-semibold text-main">Add multiple-choice question</h2>
        <input type="hidden" name="quiz_id" value={quiz.id} />
        <div>
          <label className="block text-sm font-medium text-main mb-1">Question prompt</label>
          <textarea
            name="prompt"
            rows={2}
            required
            placeholder="Ask a clear question..."
            className="input"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Answer choices (select the radio button for the correct answer)
          </p>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <input
                type="radio"
                name="correct_index"
                value={i}
                defaultChecked={i === 0}
                aria-label={`Mark option ${i + 1} as correct`}
              />
              <input
                name={`option_${i}`}
                placeholder={`Option ${i + 1}${i < 2 ? " (required)" : " (optional)"}`}
                required={i < 2}
                className="input flex-1"
              />
            </div>
          ))}
        </div>

        <button type="submit" className="btn">
          Add question
        </button>
      </form>

      {/* Student attempts */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-main">
          Student Attempts ({attemptsRes.data.length})
        </h2>
        <div className="space-y-2">
          {attemptsRes.data.map((a) => (
            <div key={a.id} className="card flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium text-main">{a.profiles?.full_name ?? "Student"}</p>
                <p className="text-xs text-muted">Started {formatDateTime(a.started_at)}</p>
              </div>
              <div className="flex items-center gap-3">
                {a.finished_at ? (
                  <>
                    <span className="font-semibold text-main">{a.score ?? 0}%</span>
                    <StatusBadge status={a.passed ? "graded" : "failed"} size="sm" />
                  </>
                ) : (
                  <StatusBadge status="pending" size="sm" />
                )}
              </div>
            </div>
          ))}
          {attemptsRes.data.length === 0 && (
            <p className="text-sm text-muted">No student attempts recorded yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}
