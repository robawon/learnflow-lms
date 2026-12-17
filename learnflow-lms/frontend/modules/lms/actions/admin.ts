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
