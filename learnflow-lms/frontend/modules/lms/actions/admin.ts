"use server";

import { redirect } from "next/navigation";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import { withFlash } from "@/lib/utils";

// Server action: changes a user's role via the Express admin endpoint.
export async function setUserRole(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  const role = String(formData.get("role"));

  try {
    await serverApiFetch(`/admin/users/${id}/role`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ role }),
    });
  } catch (err) {
    redirect(withFlash("/admin", "error", err instanceof Error ? err.message : "Could not update role"));
  }

  redirect(withFlash("/admin", "msg", "Role updated"));
}

// Server action: suspends or reactivates a user account via the Express admin endpoint.
export async function setUserStatus(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  const status = String(formData.get("status"));

  try {
    await serverApiFetch(`/admin/users/${id}/status`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status }),
    });
  } catch (err) {
    redirect(withFlash("/admin", "error", err instanceof Error ? err.message : "Could not update status"));
  }

  redirect(withFlash("/admin", "msg", status === "suspended" ? "Account suspended" : "Account activated"));
}

// Server action: updates any course's publication status from the admin courses page.
export async function setCourseStatusAdmin(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));
  const status = String(formData.get("status"));

  try {
    await serverApiFetch(`/courses/${id}/status`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status }),
    });
  } catch (err) {
    redirect(
      withFlash("/admin/courses", "error", err instanceof Error ? err.message : "Could not update course status")
    );
  }

  redirect(withFlash("/admin/courses", "msg", `Course status updated to ${status}`));
}

// Server action: clears the reported flag on a discussion post from the moderation queue.
export async function dismissReportedPost(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));

  try {
    await serverApiFetch(`/discussions/${id}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ reported: false }),
    });
  } catch (err) {
    redirect(
      withFlash("/admin/moderation", "error", err instanceof Error ? err.message : "Could not dismiss report")
    );
  }

  redirect(withFlash("/admin/moderation", "msg", "Flag dismissed"));
}

// Server action: deletes a flagged discussion post from the moderation queue.
export async function deleteReportedPost(formData: FormData) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const id = String(formData.get("id"));

  try {
    await serverApiFetch(`/discussions/${id}`, {
      method: "DELETE",
      token,
    });
  } catch (err) {
    redirect(
      withFlash("/admin/moderation", "error", err instanceof Error ? err.message : "Could not delete post")
    );
  }

  redirect(withFlash("/admin/moderation", "msg", "Reported post removed"));
}
