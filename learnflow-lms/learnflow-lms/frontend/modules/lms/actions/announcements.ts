"use server";

import { redirect } from "next/navigation";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import { formText, withFlash } from "@/lib/utils";

// Redirects back to the instructor's course editor with a status message or error.
function back(courseId: string, kind: "msg" | "error", message: string): never {
  redirect(withFlash(`/instructor/courses/${courseId}`, kind, message));
}

// Server action: posts a new announcement to a course via Express POST /courses/:id/announcements.
export async function createAnnouncement(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const title = formText(formData, "title");
  if (!title) back(courseId, "error", "Announcement title is required");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/${courseId}/announcements`, {
      method: "POST",
      token,
      body: JSON.stringify({
        title,
        body: formText(formData, "body"),
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not post announcement";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Announcement posted to enrolled students");
}

// Server action: updates an existing announcement via Express PATCH /announcements/:id.
export async function updateAnnouncement(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const id = String(formData.get("id"));
  const title = formText(formData, "title");
  if (!title) back(courseId, "error", "Announcement title is required");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/announcements/${id}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({
        title,
        body: formText(formData, "body"),
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not update announcement";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Announcement updated");
}

// Server action: deletes an announcement via Express DELETE /announcements/:id.
export async function deleteAnnouncement(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const id = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/announcements/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete announcement";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Announcement deleted");
}
