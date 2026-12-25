"use server";

import { redirect } from "next/navigation";
import type { SignedUploadResponse } from "@/lib/api/client";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { StudySession } from "@/lib/types";
import { formText, withFlash } from "@/lib/utils";

// Redirects back to a study session's page with a message or an error.
function backToSession(sessionId: string, kind: "msg" | "error", message: string): never {
  redirect(withFlash(`/student/planner/sessions/${sessionId}`, kind, message));
}

// Server action: plans a new study session via Express POST /me/study-sessions.
export async function createSession(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const target = String(formData.get("target") ?? "");
  const title = formText(formData, "title");
  const startRaw = formText(formData, "planned_start");
  const minutes = Number(formData.get("planned_minutes") ?? 60);
  const confidence = Number(formData.get("confidence") ?? 3);
  const methodChoice = String(formData.get("method_id") ?? "auto");
  const form = "/student/planner/new";

  if (!target || !title || !startRaw || !(minutes > 0)) {
    redirect(withFlash(form, "error", "Choose what you study, a title, a start time and a length"));
  }

  let createdId: string | null = null;
  let errorMsg: string | null = null;

  try {
    const created = await serverApiFetch<StudySession>("/me/study-sessions", {
      method: "POST",
      token,
      body: JSON.stringify({
        target,
        title,
        planned_start: new Date(startRaw).toISOString(),
        planned_minutes: minutes,
        confidence,
        method_id: methodChoice === "auto" ? "auto" : Number(methodChoice),
      }),
    });
    createdId = created.id;
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not plan study session";
  }

  if (errorMsg || !createdId) {
    redirect(withFlash(form, "error", errorMsg ?? "Could not plan study session"));
  }
  redirect(`/student/planner/sessions/${createdId}`);
}

// Server action: finishes a study session via Express POST /study-sessions/:id/finish.
export async function finishSession(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const sessionId = String(formData.get("session_id"));
  const outcome = String(formData.get("outcome")) === "partial" ? "partial" : "completed";
  const actualMinutes = Math.max(0, Math.round(Number(formData.get("actual_minutes") ?? 0)));
  const ratingRaw = formText(formData, "rating");
  const rating = ratingRaw ? Number(ratingRaw) : null;

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/study-sessions/${sessionId}/finish`, {
      method: "POST",
      token,
      body: JSON.stringify({
        outcome,
        actual_minutes: actualMinutes,
        notes: formText(formData, "notes"),
        rating: rating && rating >= 1 && rating <= 5 ? rating : null,
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not finish study session";
  }

  if (errorMsg) backToSession(sessionId, "error", errorMsg);
  backToSession(sessionId, "msg", "Session saved. Well done!");
}

// Server action: updates a study session's title, start time, or duration (marks student_edited = true).
export async function updateStudySession(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const sessionId = String(formData.get("session_id"));
  const title = formText(formData, "title");
  const startRaw = formText(formData, "planned_start");
  const minutesRaw = formText(formData, "planned_minutes");

  const body: Record<string, unknown> = {};
  if (title) body.title = title;
  if (startRaw) body.planned_start = new Date(startRaw).toISOString();
  if (minutesRaw) body.planned_minutes = Number(minutesRaw);

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/study-sessions/${sessionId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify(body),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not update study session";
  }

  if (errorMsg) backToSession(sessionId, "error", errorMsg);
  backToSession(sessionId, "msg", "Session updated and protected from automatic overwrite.");
}

// Server action: marks a planned session as missed via Express POST /study-sessions/:id/missed.
export async function markMissed(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/study-sessions/${id}/missed`, {
      method: "POST",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not mark session as missed";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect(withFlash("/student/planner", "msg", "Session marked as missed"));
}

// Server action: reschedules a missed or planned session via Express POST /study-sessions/:id/reschedule.
export async function rescheduleSession(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  const startRaw = formText(formData, "planned_start");
  if (!startRaw) redirect(withFlash("/student/planner", "error", "Pick a new time"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/study-sessions/${id}/reschedule`, {
      method: "POST",
      token,
      body: JSON.stringify({
        planned_start: new Date(startRaw).toISOString(),
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not reschedule session";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect(withFlash("/student/planner", "msg", "Session rescheduled"));
}

// Server action: deletes a study session via Express DELETE /study-sessions/:id.
export async function deleteSession(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/study-sessions/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete session";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect(withFlash("/student/planner", "msg", "Session deleted"));
}

// Server action: uploads a personal material via signed URL and registers it on Express POST /me/personal-materials.
export async function uploadPersonalMaterial(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const sessionId = String(formData.get("session_id"));
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) backToSession(sessionId, "error", "Choose a file to upload");

  let errorMsg: string | null = null;
  try {
    const signed = await serverApiFetch<SignedUploadResponse>("/files/signed-upload", {
      method: "POST",
      token,
      body: JSON.stringify({
        bucket: "personal-materials",
        fileName: file.name,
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

    await serverApiFetch("/me/personal-materials", {
      method: "POST",
      token,
      body: JSON.stringify({
        session_id: sessionId,
        title: formText(formData, "title") ?? file.name,
        file_path: signed.path,
        file_type: file.type || null,
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not upload personal material";
  }

  if (errorMsg) backToSession(sessionId, "error", errorMsg);
  backToSession(sessionId, "msg", "Material added to this session");
}

// Server action: attaches an existing course material to a session via Express POST /study-sessions/:id/materials.
export async function attachCourseMaterial(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const sessionId = String(formData.get("session_id"));
  const materialId = String(formData.get("material_id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/study-sessions/${sessionId}/materials`, {
      method: "POST",
      token,
      body: JSON.stringify({ material_id: materialId }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not attach course material";
  }

  if (errorMsg) backToSession(sessionId, "error", errorMsg);
  backToSession(sessionId, "msg", "Material attached");
}

// Server action: detaches a material from a session via Express DELETE /session-materials/:id.
export async function detachMaterial(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const sessionId = String(formData.get("session_id"));
  const id = String(formData.get("id"));

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/session-materials/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not detach material";
  }

  if (errorMsg) backToSession(sessionId, "error", errorMsg);
  backToSession(sessionId, "msg", "Material removed from this session");
}

// Server action: creates a personal study task via Express POST /me/study-tasks.
export async function createStudyTask(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const title = formText(formData, "title");
  if (!title) redirect(withFlash("/student/planner", "error", "Task title is required"));

  const dueRaw = formText(formData, "due_at");
  const estRaw = formText(formData, "est_minutes");
  const priority = String(formData.get("priority") ?? "medium");

  let errorMsg: string | null = null;
  try {
    await serverApiFetch("/me/study-tasks", {
      method: "POST",
      token,
      body: JSON.stringify({
        title,
        due_at: dueRaw ? new Date(dueRaw).toISOString() : null,
        priority: ["low", "medium", "high"].includes(priority) ? priority : "medium",
        est_minutes: estRaw ? Number(estRaw) : null,
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not create study task";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect(withFlash("/student/planner", "msg", "Study task added"));
}

// Server action: toggles a study task between pending and completed via Express PATCH /study-tasks/:id.
export async function toggleStudyTask(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  const nextStatus = String(formData.get("status")) === "completed" ? "pending" : "completed";

  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/study-tasks/${id}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status: nextStatus }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not update task";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect("/student/planner");
}

// Server action: deletes a study task via Express DELETE /study-tasks/:id.
export async function deleteStudyTask(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/study-tasks/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete task";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect("/student/planner");
}

// Server action: updates the student's study goals and preferences via Express PUT /me/planner-preferences.
export async function savePlannerPreferences(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const dailyGoal = Number(formData.get("daily_goal_min") ?? 120);
  const weeklyGoal = Number(formData.get("weekly_goal_min") ?? 600);
  const remindMinutes = Number(formData.get("remind_minutes") ?? 15);

  let errorMsg: string | null = null;
  try {
    await serverApiFetch("/me/planner-preferences", {
      method: "PUT",
      token,
      body: JSON.stringify({
        daily_goal_min: dailyGoal,
        weekly_goal_min: weeklyGoal,
        remind_minutes: remindMinutes,
        streaks_enabled: true,
        prefers_group: formData.get("prefers_group") === "on",
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not save study goals";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect(withFlash("/student/planner", "msg", "Study goals updated"));
}

// Server action: adds a weekly study availability slot via Express POST /me/study-availability.
export async function addStudyAvailability(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const weekday = Number(formData.get("weekday") ?? 1);
  const startTime = formText(formData, "start_time");
  const endTime = formText(formData, "end_time");

  if (!startTime || !endTime) {
    redirect(withFlash("/student/planner", "error", "Start and end time are required"));
  }

  let errorMsg: string | null = null;
  try {
    await serverApiFetch("/me/study-availability", {
      method: "POST",
      token,
      body: JSON.stringify({
        weekday,
        start_time: startTime,
        end_time: endTime,
      }),
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not add study window";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect(withFlash("/student/planner", "msg", "Study availability window added"));
}

// Server action: removes a weekly study availability slot via Express DELETE /study-availability/:id.
export async function deleteStudyAvailability(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/study-availability/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete study window";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect("/student/planner");
}

// Server action: deletes a personal uploaded note via Express DELETE /personal-materials/:id.
export async function deletePersonalMaterial(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  let errorMsg: string | null = null;
  try {
    await serverApiFetch(`/personal-materials/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Could not delete note";
  }

  if (errorMsg) redirect(withFlash("/student/planner", "error", errorMsg));
  redirect(withFlash("/student/planner", "msg", "Personal note deleted"));
}

