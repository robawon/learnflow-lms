import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import InstructorQuizStudio from "@/components/lms/InstructorQuizStudio";
import Flash from "@/components/ui/Flash";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import type { Profile, QuizAttempt, QuizDetail } from "@/lib/types";

// Instructor / Admin / Department Head Quiz Studio page.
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

  const [meRes, attemptsRes] = await Promise.all([
    serverApiFetch<Profile>("/me", { token }).catch(() => null),
    serverApiFetchPaginated<QuizAttempt>(`/quizzes/${params.id}/attempts?page=1&pageSize=100`, {
      token,
    }).catch(() => ({ data: [] as QuizAttempt[] })),
  ]);

  const readOnly = meRes?.role === "department_head";

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/instructor/courses/${quiz.course_id}/quizzes`}
          className="text-sm font-medium text-primary hover:underline"
        >
          &larr; Back to {quiz.courses?.title ?? "Course"} quizzes
        </Link>
        <h1 className="mt-1 font-serif text-2xl font-bold text-main">{quiz.title}</h1>
        <p className="text-sm text-muted">
          Pass score {quiz.pass_score ?? 50}% &middot; {quiz.max_attempts ?? 1} attempt(s)
          {quiz.duration_min ? ` · ${quiz.duration_min} min` : ""}
          {quiz.pool_size ? ` · Pool of ${quiz.pool_size}` : ""}
          {readOnly ? " · Read-only department view" : ""}
        </p>
      </div>

      <Flash msg={searchParams.msg} error={searchParams.error} />

      <InstructorQuizStudio
        initialQuiz={quiz}
        initialAttempts={attemptsRes.data}
        readOnly={readOnly}
      />
    </div>
  );
}
