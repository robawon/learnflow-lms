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

      <div className="border-b border-border/60 pb-4">
        <p className="text-xs font-bold uppercase tracking-wider text-primary">
          {quiz.courses?.title ?? "Course Quiz"}
        </p>
        <h1 className="font-serif text-3xl font-bold text-main mt-1">{quiz.title}</h1>
        {quiz.due_at && (
          <p className="text-sm text-muted mt-1">Due {formatDateTime(quiz.due_at)}</p>
        )}
      </div>

      <QuizRunner quiz={quiz} />
    </div>
  );
}
