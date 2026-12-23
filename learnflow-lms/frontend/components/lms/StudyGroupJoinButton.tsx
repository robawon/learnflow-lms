"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api/client";

// Inline join/leave action bar on the Study Group detail page.
export default function StudyGroupJoinButton({
  groupId,
  isMember,
}: {
  groupId: string;
  isMember: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Joins or leaves the group and reloads the detail page cleanly.
  async function handleToggle() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (isMember) {
        await apiFetch(`/study-groups/${groupId}/leave`, { method: "DELETE" });
        window.location.assign("/student/groups");
      } else {
        await apiFetch(`/study-groups/${groupId}/join`, { method: "POST" });
        window.location.reload();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update group membership.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={busy}
        onClick={handleToggle}
        className={isMember ? "btn-ghost text-xs" : "btn text-xs"}
      >
        {busy ? "Updating..." : isMember ? "Leave group" : "Join group"}
      </button>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
