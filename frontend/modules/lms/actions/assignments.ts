"use server";

import { redirect } from "next/navigation";
import type { SignedUploadResponse } from "@/lib/api/client";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import { formText, withFlash } from "@/lib/utils";

// Redirects back to a course's assignments page (instructor) with a message or error.
function backToList(courseId: string, kind: "msg" | "error", message: string): never {
  redirect(withFlash(`/instructor/courses/${courseId}/assignments`, kind, message));
}

// Redirects back to the grading page of one assignment (instructor) with a message or error.
function backToGrading(assignmentId: string, kind: "msg" | "error", message: string): never {
  redirect(withFlash(`/instructor/assignments/${assignmentId}`, kind, message));
}

// Redirects back to an assignment page (student) with a message or error.
function backToStudent(assignmentId: string, kind: "msg" | "error", message: string): never {
  redirect(withFlash(`/student/assignments/${assignmentId}`, kind, message));
}

// Server action: creates an assignment via Express POST /assignments.
export async function createAssignment(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const title = formText(formData, "title");
  const dueRaw = formText(formData, "due_at");
  if (!title || !dueRaw) backToList(courseId, "error", "Title and due date are required");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch("/assignments", {
      method: "POST",
      token,
      body: JSON.stringify({
        course_id: courseId,
        title,
        instructions: formText(formData, "instructions"),
        due_at: new Date(dueRaw).toISOString(),
        max_score: Number(formData.get("max_score") ?? 100),
        allow_resubmit: formData.get("allow_resubmit") === "on",
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not create assignment";
  }

  if (errorMsg) backToList(courseId, "error", errorMsg);
  backToList(courseId, "msg", "Assignment created");
}

// Server action: updates an existing assignment via Express PATCH /assignments/:id.
export async function updateAssignment(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const assignmentId = String(formData.get("id"));
  const title = formText(formData, "title");
  const dueRaw = formText(formData, "due_at");
  if (!title || !dueRaw) backToList(courseId, "error", "Title and due date are required");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/assignments/${assignmentId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({
        title,
        instructions: formText(formData, "instructions"),
        due_at: new Date(dueRaw).toISOString(),
        max_score: Number(formData.get("max_score") ?? 100),
        allow_resubmit: formData.get("allow_resubmit") === "on",
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not update assignment";
  }

  if (errorMsg) backToList(courseId, "error", errorMsg);
  backToList(courseId, "msg", "Assignment updated");
}

// Server action: deletes an assignment via Express DELETE /assignments/:id.
export async function deleteAssignment(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const courseId = String(formData.get("course_id"));
  const assignmentId = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/assignments/${assignmentId}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete assignment";
  }

  if (errorMsg) backToList(courseId, "error", errorMsg);
  backToList(courseId, "msg", "Assignment deleted");
}

// Server action: grades a student's submission via Express PATCH /submissions/:id/grade.
export async function gradeSubmission(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const assignmentId = String(formData.get("assignment_id"));
  const submissionId = String(formData.get("submission_id"));
  const rawScore = formText(formData, "score");
  if (rawScore === null) backToGrading(assignmentId, "error", "Enter a score");

  const score = Number(rawScore);
  if (Number.isNaN(score) || score < 0) {
    backToGrading(assignmentId, "error", "Enter a valid non-negative score");
  }

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/submissions/${submissionId}/grade`, {
      method: "PATCH",
      token,
      body: JSON.stringify({
        score,
        feedback: formText(formData, "feedback"),
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not save grade";
  }

  if (errorMsg) backToGrading(assignmentId, "error", errorMsg);
  backToGrading(assignmentId, "msg", "Grade saved");
}

// Server action: submits a student's answer (text and/or file via signed upload) to Express.
export async function submitAssignment(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const assignmentId = String(formData.get("assignment_id"));
  const answer = formText(formData, "text_answer");
  const file = formData.get("file") as File | null;
  const hasFile = !!file && file.size > 0;
  if (!answer && !hasFile) backToStudent(assignmentId, "error", "Write an answer or attach a file");

  let errorMsg: string | null = null;
  try {
    let filePath: string | null = null;
    if (hasFile && file) {
      const signed = await serverApiFetch<SignedUploadResponse>("/files/signed-upload", {
        method: "POST",
        token,
        body: JSON.stringify({
          bucket: "submissions",
          fileName: file.name,
          assignmentId,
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
        throw new Error(`File upload failed (${putRes.status})`);
      }

      filePath = signed.path;
    }

    await serverApiFetch(`/assignments/${assignmentId}/submissions`, {
      method: "POST",
      token,
      body: JSON.stringify({
        text_answer: answer,
        file_path: filePath,
      }),
    });
  } catch (err) {
    errorMsg =
      err instanceof Error
        ? err.message
        : "You cannot submit this assignment (already submitted, or not enrolled).";
  }

  if (errorMsg) backToStudent(assignmentId, "error", errorMsg);
  backToStudent(assignmentId, "msg", "Submitted successfully");
}
