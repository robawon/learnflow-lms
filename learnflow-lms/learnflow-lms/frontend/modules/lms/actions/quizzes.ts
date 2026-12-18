"use server";

import { redirect } from "next/navigation";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import { formText, withFlash } from "@/lib/utils";

// Redirects back to a course's quizzes list page with a flash message or error.
function backToCourseQuizzes(courseId: string, kind: "msg" | "error", message: string): never {
  redirect(withFlash(`/instructor/courses/${courseId}/quizzes`, kind, message));
}

// Redirects back to a quiz's question editor page with a flash message or error.
function backToQuizEditor(quizId: string, kind: "msg" | "error", message: string): never {
  redirect(withFlash(`/instructor/quizzes/${quizId}`, kind, message));
}

// Server action: creates a new quiz for a course via Express POST /courses/:id/quizzes.
export async function createQuiz(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const title = formText(formData, "title");
  if (!title) backToCourseQuizzes(courseId, "error", "Quiz title is required");

  const durationRaw = formText(formData, "duration_min");
  let errorMsg: string | null = null;
  let createdId: string | null = null;

  try {
    const created = await serverApiFetch<{ id: string }>(`/courses/${courseId}/quizzes`, {
      method: "POST",
      token,
      body: JSON.stringify({
        title,
        opens_at: formText(formData, "opens_at"),
        due_at: formText(formData, "due_at"),
        duration_min: durationRaw ? Number(durationRaw) : null,
        pass_score: Number(formData.get("pass_score") ?? 50),
        max_attempts: Number(formData.get("max_attempts") ?? 1),
        shuffle: formData.get("shuffle") === "on",
      }),
    });
    createdId = created.id;
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not create quiz";
  }

  if (errorMsg || !createdId) {
    backToCourseQuizzes(courseId, "error", errorMsg ?? "Could not create quiz");
  }
  redirect(withFlash(`/instructor/quizzes/${createdId}`, "msg", "Quiz created. Add questions below."));
}

// Server action: updates quiz settings via Express PATCH /quizzes/:id.
export async function updateQuiz(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const quizId = String(formData.get("id"));
  const redirectTo = formText(formData, "redirect_to");
  const title = formText(formData, "title");
  if (!title) backToCourseQuizzes(courseId, "error", "Quiz title is required");

  const durationRaw = formText(formData, "duration_min");
  let errorMsg: string | null = null;

  try {
    await serverApiFetch(`/quizzes/${quizId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({
        title,
        opens_at: formText(formData, "opens_at"),
        due_at: formText(formData, "due_at"),
        duration_min: durationRaw ? Number(durationRaw) : null,
        pass_score: Number(formData.get("pass_score") ?? 50),
        max_attempts: Number(formData.get("max_attempts") ?? 1),
        shuffle: formData.get("shuffle") === "on",
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not update quiz";
  }

  if (redirectTo) {
    if (errorMsg) redirect(withFlash(redirectTo, "error", errorMsg));
    redirect(withFlash(redirectTo, "msg", "Quiz updated"));
  }
  if (errorMsg) backToCourseQuizzes(courseId, "error", errorMsg);
  backToCourseQuizzes(courseId, "msg", "Quiz updated");
}

// Server action: deletes a quiz via Express DELETE /quizzes/:id.
export async function deleteQuiz(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const quizId = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/quizzes/${quizId}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete quiz";
  }

  if (errorMsg) backToCourseQuizzes(courseId, "error", errorMsg);
  backToCourseQuizzes(courseId, "msg", "Quiz deleted");
}

// Server action: adds a multiple-choice question with options via Express POST /quizzes/:id/questions.
export async function addQuizQuestion(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const quizId = String(formData.get("quiz_id"));
  const prompt = formText(formData, "prompt");
  const correctIndex = Number(formData.get("correct_index") ?? 0);

  if (!prompt) backToQuizEditor(quizId, "error", "Question prompt is required");

  const options: Array<{ label: string; is_correct: boolean }> = [];
  for (let i = 0; i < 4; i++) {
    const label = formText(formData, `option_${i}`);
    if (label) {
      options.push({
        label,
        is_correct: i === correctIndex,
      });
    }
  }

  if (options.length < 2) {
    backToQuizEditor(quizId, "error", "Provide at least 2 answer options");
  }
  if (!options.some((o) => o.is_correct)) {
    backToQuizEditor(quizId, "error", "Mark one filled option as the correct answer");
  }

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/quizzes/${quizId}/questions`, {
      method: "POST",
      token,
      body: JSON.stringify({ prompt, options }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not add question";
  }

  if (errorMsg) backToQuizEditor(quizId, "error", errorMsg);
  backToQuizEditor(quizId, "msg", "Question added");
}

// Server action: deletes a quiz question via Express DELETE /quiz-questions/:id.
export async function deleteQuizQuestion(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const quizId = String(formData.get("quiz_id"));
  const questionId = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/quiz-questions/${questionId}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete question";
  }

  if (errorMsg) backToQuizEditor(quizId, "error", errorMsg);
  backToQuizEditor(quizId, "msg", "Question removed");
}
