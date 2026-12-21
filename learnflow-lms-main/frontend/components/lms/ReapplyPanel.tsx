"use client";

import React, { useState } from "react";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import { apiFetch, uploadViaSignedUrl } from "@/lib/api/client";
import { createClient } from "@/lib/supabase/client";
import type { InstructorApplication } from "@/lib/types";

// Client reapplication form for rejected instructor applicants.
export default function ReapplyPanel({ latest }: { latest: InstructorApplication | null }) {
  const [institution, setInstitution] = useState(latest?.institution ?? "");
  const [department, setDepartment] = useState(latest?.department ?? "");
  const [qualifications, setQualifications] = useState(latest?.qualifications ?? "");
  const [bio, setBio] = useState(latest?.bio ?? "");
  const [reason, setReason] = useState(latest?.reason ?? "");
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function handleCvChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setCvFile(null);
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("CV must be a PDF file (.pdf).");
      e.target.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("CV file must be 10 MB or smaller.");
      e.target.value = "";
      return;
    }
    setError("");
    setCvFile(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      let cvPath = latest?.cv_path ?? null;
      if (cvFile) {
        const uploaded = await uploadViaSignedUrl({ bucket: "instructor-cvs", file: cvFile });
        cvPath = uploaded.path;
      }

      await apiFetch("/me/instructor-application/reapply", {
        method: "POST",
        body: JSON.stringify({
          institution: institution.trim(),
          department: department.trim(),
          qualifications: qualifications.trim(),
          bio: bio.trim(),
          reason: reason.trim() || null,
          cv_path: cvPath,
        }),
      });

      await createClient().auth.signOut().catch(() => {});
      await fetch("/auth/signout", {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      }).catch(() => {});
      window.location.assign("/login?status=pending");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit reapplication.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <Flash error={error || undefined} />

      {latest?.review_note && (
        <div className="rounded-2xl border border-danger/30 bg-danger-subtle p-5 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-danger">Reviewer Note</p>
          <p className="text-sm text-main whitespace-pre-line">{latest.review_note}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="rounded-3xl border border-border bg-surface p-7 shadow-sm space-y-4">
        <div className="border-b border-border pb-3">
          <h2 className="font-serif text-xl font-bold text-main">Update & Reapply</h2>
          <p className="text-xs text-muted mt-0.5">
            Address the feedback above and resubmit your credentials for review.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Institution *
            </label>
            <input
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              required
              className="input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Department *
            </label>
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              required
              className="input"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
            Field or qualifications *
          </label>
          <input
            value={qualifications}
            onChange={(e) => setQualifications(e.target.value)}
            required
            className="input"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
            Short bio *
          </label>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={3}
            required
            className="input"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
            Reason for teaching (optional)
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="input"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
            Updated CV PDF (optional)
          </label>
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleCvChange}
            className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-main"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
          <GlowButton type="submit" variant="accent" size="md" disabled={loading}>
            <span>{loading ? "Submitting..." : "Reapply for Instructor Access"}</span>
          </GlowButton>
        </div>
      </form>

      <div className="flex justify-end">
        <form action="/auth/signout" method="post">
          <button className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-semibold text-muted hover:border-danger/40 hover:text-danger transition">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
