import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import QuizRunner from "@/components/lms/QuizRunner";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { QuizDetail } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Student quiz page: loads quiz details & previous attempts via Express GET /quizzes/:quizId.
export default async function StudentQuizPage({
  params,
}: {
  params: { id: string; quizId: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let quiz: QuizDetail;
  try {
    quiz = await serverApiFetch<QuizDetail>(`/quizzes/${params.quizId}`, { token });
  } catch {
    notFound();
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <Link
        href={`/student/courses/${params.id}`}
        className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-main"
      >
        &larr; Back to {quiz.courses?.title ?? "course"}
      </Link>

      <div className="border-b border-border/60 pb-4 space-y-1.5">
        <p className="text-xs font-bold uppercase tracking-wider text-primary">
          {quiz.courses?.title ?? "Course Quiz"}
        </p>
        <h1 className="font-serif text-3xl font-bold text-main">{quiz.title}</h1>
        {quiz.due_at && (
          <p className="text-sm text-muted">Due {formatDateTime(quiz.due_at)}</p>
        )}
        {quiz.description && (
          <p className="text-sm text-muted pt-1">{quiz.description}</p>
        )}
        {quiz.instructions && (
          <div className="mt-2 rounded-xl border border-border bg-surface-2/40 p-3 text-sm text-main whitespace-pre-wrap">
            {quiz.instructions}
          </div>
        )}
      </div>

      <QuizRunner quiz={quiz} />
    </div>
  );
}
