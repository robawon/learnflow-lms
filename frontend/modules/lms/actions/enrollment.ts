"use server";

import { redirect } from "next/navigation";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import { withFlash } from "@/lib/utils";

// Server action: enrolls the authenticated student in a published course via Express POST /courses/:id/enroll.
export async function enrollInCourse(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const page = `/courses/${courseId}`;

  let enrollmentStatus: string | null = null;
  let errorMsg: string | null = null;

  try {
    const res = await serverApiFetch<{ id: string; status: string }>(`/courses/${courseId}/enroll`, {
      method: "POST",
      token,
    });
    enrollmentStatus = res.status;
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not enroll in course";
  }

  if (errorMsg) redirect(withFlash(page, "error", errorMsg));
  if (enrollmentStatus === "active") redirect(`/student/courses/${courseId}`);
  redirect(withFlash(page, "msg", "Request sent. The instructor will approve it."));
}

// Server action: withdraws the authenticated student from a course via Express DELETE /courses/:id/enroll.
export async function withdrawFromCourse(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  await serverApiFetch(`/courses/${courseId}/enroll`, {
    method: "DELETE",
    token,
  });

  redirect("/student/courses");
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
