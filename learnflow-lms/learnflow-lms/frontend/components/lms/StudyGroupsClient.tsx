"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch, apiFetchPaginated } from "@/lib/api/client";
import type { StudyGroup } from "@/lib/types";

interface CourseOption {
  id: string;
  title: string;
}

// Interactive Peer Study Groups hub: browse, filter, create, join, and leave study groups via Express API.
export default function StudyGroupsClient({
  initialGroups,
  enrolledCourses,
}: {
  initialGroups: StudyGroup[];
  enrolledCourses: CourseOption[];
}) {
  const router = useRouter();
  const [groups, setGroups] = useState<StudyGroup[]>(initialGroups);
  const [mineOnly, setMineOnly] = useState(false);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [courseId, setCourseId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Refreshes group list from Express GET /study-groups.
  async function loadGroups(nextMineOnly: boolean) {
    setMineOnly(nextMineOnly);
    setError(null);
    try {
      const res = await apiFetchPaginated<StudyGroup>(
        `/study-groups?page=1&pageSize=30&mineOnly=${nextMineOnly}`
      );
      setGroups(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load study groups");
    }
  }

  // Creates a new study group and opens it.
  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiFetch<StudyGroup>("/study-groups", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          goal: goal.trim() || null,
          course_id: courseId || null,
        }),
      });
      router.push(`/student/groups/${created.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create study group");
    } finally {
      setBusy(false);
    }
  }

  // Joins or leaves a study group.
  async function handleMembership(group: StudyGroup) {
    setError(null);
    try {
      if (group.is_member) {
        await apiFetch(`/study-groups/${group.id}/leave`, { method: "DELETE" });
      } else {
        await apiFetch(`/study-groups/${group.id}/join`, { method: "POST" });
      }
      await loadGroups(mineOnly);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update membership");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => loadGroups(false)}
          className={!mineOnly ? "btn text-xs" : "btn-ghost text-xs"}
        >
          All available groups
        </button>
        <button
          type="button"
          onClick={() => loadGroups(true)}
          className={mineOnly ? "btn text-xs" : "btn-ghost text-xs"}
        >
          My groups
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-2 text-sm text-danger">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.id} className="card flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {g.courses?.title ?? "General Study Group"}
                </span>
                {g.is_member && <StatusBadge status="active" size="sm" />}
              </div>
              <Link
                href={`/student/groups/${g.id}`}
                className="block font-serif text-lg font-bold text-main hover:text-primary hover:underline"
              >
                {g.name}
              </Link>
              {g.goal && <p className="text-sm text-muted line-clamp-2">{g.goal}</p>}
              <p className="text-xs text-muted">
                {g.member_count ?? 1} member(s) &middot; Created by {g.profiles?.full_name ?? "Student"}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link href={`/student/groups/${g.id}`} className="btn text-xs">
                Open group
              </Link>
              <button
                type="button"
                onClick={() => handleMembership(g)}
                className="btn-ghost text-xs"
              >
                {g.is_member ? "Leave" : "Join"}
              </button>
            </div>
          </div>
        ))}
        {groups.length === 0 && (
          <p className="text-muted sm:col-span-2">
            {mineOnly ? "You have not joined any study groups yet." : "No study groups yet. Create one below!"}
          </p>
        )}
      </div>

      {/* Create a study group */}
      <form onSubmit={handleCreate} className="card max-w-2xl space-y-3">
        <h2 className="font-semibold text-main">Start a new study group</h2>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          placeholder="Group name (e.g. Algorithms Midterm Prep)"
          className="input"
        />
        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          rows={2}
          placeholder="Shared goal or weekly schedule (optional)"
          className="input"
        />
        <select
          value={courseId}
          onChange={(e) => setCourseId(e.target.value)}
          className="input"
        >
          <option value="">Open to any LearnFlow student</option>
          {enrolledCourses.map((c) => (
            <option key={c.id} value={c.id}>
              Course: {c.title}
            </option>
          ))}
        </select>
        <button type="submit" disabled={busy} className="btn">
          {busy ? "Creating..." : "Create study group"}
        </button>
      </form>
    </div>
  );
}
