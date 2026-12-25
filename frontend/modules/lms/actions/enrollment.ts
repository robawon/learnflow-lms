"use server";

import { redirect } from "next/navigation";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import { withFlash } from "@/lib/utils";

// Self-enrollment is disabled; enrollments are assigned by department heads and admins.
export async function enrollInCourse(formData: FormData) {
  const courseId = String(formData.get("course_id"));
  redirect(
    withFlash(
      `/courses/${courseId}`,
      "error",
      "Enrollment is managed by your department head or administrator."
    )
  );
}

// Self-withdrawal is disabled; enrollments are managed by department heads and admins.
export async function withdrawFromCourse(formData: FormData) {
  const courseId = String(formData.get("course_id"));
  redirect(
    withFlash(
      `/student/courses/${courseId}`,
      "error",
      "Contact your department head or administrator to change your enrollment."
    )
  );
}

// Server action: marks or unmarks a lesson complete via Express /lessons/:id/complete.
export async function toggleLessonComplete(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const lessonId = String(formData.get("lesson_id"));
  const wasCompleted = formData.get("completed") === "1";

  await serverApiFetch(`/lessons/${lessonId}/complete`, {
    method: wasCompleted ? "DELETE" : "POST",
    token,
  });

  redirect(`/student/courses/${courseId}`);
}
