"use client";

import { useState } from "react";
import CourseFields from "@/components/lms/CourseFields";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import { apiFetch } from "@/lib/api/client";
import type { Course } from "@/lib/types";

// Client form for creating a new draft course directly via POST /api/v1/courses (avoids Server Action origin/CSRF failures).
export default function NewCourseForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  // Validates form values, submits course creation to Express API, and navigates to the course editor.
  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;

    const formData = new FormData(e.currentTarget);
    const title = String(formData.get("title") ?? "").trim();
    if (title.length < 2) {
      setError("Course title must be at least 2 characters.");
      return;
    }

    const minQuizRaw = Number(formData.get("min_quiz_score") ?? 50);
    const payload = {
      title,
      description: String(formData.get("description") ?? "").trim() || null,
      category: String(formData.get("category") ?? "").trim() || null,
      kind: String(formData.get("kind") ?? "theory"),
      enrollment: String(formData.get("enrollment") ?? "open"),
      min_quiz_score: Number.isFinite(minQuizRaw) ? Math.min(100, Math.max(0, minQuizRaw)) : 50,
      objectives: String(formData.get("objectives") ?? "").trim() || null,
      prerequisites: String(formData.get("prerequisites") ?? "").trim() || null,
    };

    setBusy(true);
    setError(undefined);
    try {
      const created = await apiFetch<Course>("/courses", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!created?.id) {
        throw new Error("The course was saved, but its ID was not returned. Check My courses.");
      }
      window.location.assign(`/instructor/courses/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create course. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card max-w-2xl space-y-5">
      <Flash error={error} />
      <CourseFields />
      <div className="flex items-center gap-3 pt-2">
        <GlowButton type="submit" variant="primary" disabled={busy}>
          {busy ? "Creating course..." : "Create course"}
        </GlowButton>
        <a href="/instructor" className="btn-ghost text-sm">
          Cancel
        </a>
      </div>
    </form>
  );
}
