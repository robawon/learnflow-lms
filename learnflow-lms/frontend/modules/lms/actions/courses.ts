"use server";

import { redirect } from "next/navigation";
import type { SignedUploadResponse } from "@/lib/api/client";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Course } from "@/lib/types";
import { formText, withFlash } from "@/lib/utils";

// Collects the course detail fields from the create/edit form into one object.
function courseFields(formData: FormData) {
  return {
    title: formText(formData, "title"),
    description: formText(formData, "description"),
    category: formText(formData, "category"),
    kind: formText(formData, "kind") ?? "theory",
    objectives: formText(formData, "objectives"),
    prerequisites: formText(formData, "prerequisites"),
    enrollment: formText(formData, "enrollment") ?? "open",
    min_quiz_score: Number(formData.get("min_quiz_score") ?? 50),
  };
}

// Redirects back to a course's editor page with a message or an error.
function back(courseId: string, kind: "msg" | "error", message: string): never {
  redirect(withFlash(`/instructor/courses/${courseId}`, kind, message));
}

// Server action: creates a draft course via Express POST /courses and opens its editor.
export async function createCourse(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const fields = courseFields(formData);
  if (!fields.title) redirect(withFlash("/instructor/courses/new", "error", "Title is required"));

  let createdId: string | null = null;
  let errorMsg: string | null = null;

  try {
    const course = await serverApiFetch<Course>("/courses", {
      method: "POST",
      token,
      body: JSON.stringify(fields),
    });
    createdId = course.id;
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not create course";
  }

  if (errorMsg || !createdId) {
    redirect(withFlash("/instructor/courses/new", "error", errorMsg ?? "Could not create course"));
  }
  redirect(`/instructor/courses/${createdId}`);
}

// Server action: saves changes to a course's details via Express PATCH /courses/:id.
export async function updateCourse(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  const fields = courseFields(formData);
  if (!fields.title) back(id, "error", "Title is required");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/${id}`, {
      method: "PATCH",
      token,
      body: JSON.stringify(fields),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not update course";
  }

  if (errorMsg) back(id, "error", errorMsg);
  back(id, "msg", "Course saved");
}

// Server action: changes a course's status (draft, published or archived) via Express PATCH /courses/:id/status.
export async function setCourseStatus(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  const status = String(formData.get("status"));
  if (!["draft", "published", "archived"].includes(status)) back(id, "error", "Invalid status");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/${id}/status`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not update status";
  }

  if (errorMsg) back(id, "error", errorMsg);
  back(id, "msg", `Course is now ${status}`);
}

// Server action: deletes a course via Express DELETE /courses/:id and returns to the instructor portal.
export async function deleteCourse(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete course";
  }

  if (errorMsg) back(id, "error", errorMsg);
  redirect(withFlash("/instructor", "msg", "Course deleted"));
}

// Server action: adds a module at the end of a course via Express POST /courses/:id/modules.
export async function addModule(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const title = formText(formData, "title");
  if (!title) back(courseId, "error", "Module title is required");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/${courseId}/modules`, {
      method: "POST",
      token,
      body: JSON.stringify({ title }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not add module";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Module added");
}

// Server action: updates a module's title or position via Express PATCH /courses/modules/:id.
export async function updateModule(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const moduleId = String(formData.get("id"));
  const title = formText(formData, "title");
  if (!title) back(courseId, "error", "Module title is required");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/modules/${moduleId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ title }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not update module";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Module updated");
}

// Server action: deletes a module via Express DELETE /courses/modules/:id.
export async function deleteModule(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const moduleId = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/modules/${moduleId}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete module";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Module deleted");
}

// Server action: adds a lesson to a module via Express POST /courses/modules/:id/lessons.
export async function addLesson(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const moduleId = String(formData.get("module_id"));
  const title = formText(formData, "title");
  if (!title) back(courseId, "error", "Lesson title is required");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/modules/${moduleId}/lessons`, {
      method: "POST",
      token,
      body: JSON.stringify({
        title,
        content: formText(formData, "content"),
        required: formData.get("required") !== "off",
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not add lesson";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Lesson added");
}

// Server action: updates a lesson's title, content, and required flag via Express PATCH /courses/lessons/:id.
export async function updateLesson(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const lessonId = String(formData.get("id"));
  const title = formText(formData, "title");
  if (!title) back(courseId, "error", "Lesson title is required");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/lessons/${lessonId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({
        title,
        content: formText(formData, "content"),
        required: formData.get("required") === "on",
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not update lesson";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Lesson updated");
}

// Server action: deletes a lesson via Express DELETE /courses/lessons/:id.
export async function deleteLesson(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const lessonId = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/lessons/${lessonId}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete lesson";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Lesson deleted");
}

// Server action: uploads a course material using a backend signed upload URL and registers it via Express.
export async function uploadMaterial(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) back(courseId, "error", "Choose a file to upload");

  let errorMsg: string | null = null;
  try {
    const signed = await serverApiFetch<SignedUploadResponse>("/files/signed-upload", {
      method: "POST",
      token,
      body: JSON.stringify({
        bucket: "course-materials",
        fileName: file.name,
        courseId,
      }),
    });

    const bytes = await file.arrayBuffer();
    const putRes = await fetch(signed.signedUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
      },
      body: bytes,
    });

    if (!putRes.ok) {
      throw new Error(`Storage upload failed (${putRes.status})`);
    }

    await serverApiFetch(`/courses/${courseId}/materials`, {
      method: "POST",
      token,
      body: JSON.stringify({
        module_id: formText(formData, "module_id"),
        title: formText(formData, "title") ?? file.name,
        file_path: signed.path,
        file_type: file.type || null,
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not upload material";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Material uploaded");
}

// Server action: deletes a material via Express DELETE /courses/materials/:id.
export async function deleteMaterial(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const id = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/courses/materials/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete material";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Material deleted");
}

// Server action: approves a pending enrollment via Express PATCH /enrollments/:id.
export async function approveEnrollment(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const id = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/enrollments/${id}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status: "active" }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not approve enrollment";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Enrollment approved");
}

// Server action: removes an enrollment via Express DELETE /enrollments/:id.
export async function removeEnrollment(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const id = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/enrollments/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not remove enrollment";
  }

  if (errorMsg) back(courseId, "error", errorMsg);
  back(courseId, "msg", "Enrollment removed");
}
