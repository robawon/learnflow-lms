"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch, uploadViaSignedUrl } from "@/lib/api/client";
import type { InstructorApplication, Profile } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Client panel for pending instructors: displays submitted application, allows uploading/updating a CV PDF, and checking approval status.
export default function PendingApprovalPanel({
  profile,
  initialLatest,
  history,
}: {
  profile: Profile;
  initialLatest: InstructorApplication | null;
  history: InstructorApplication[];
}) {
  const router = useRouter();
  const [latest, setLatest] = useState<InstructorApplication | null>(initialLatest);
  const [uploading, setUploading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  // Uploads a PDF CV to the private instructor-cvs bucket and attaches it to the pending application.
  async function handleCvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg("");
    setError("");

    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("CV must be a PDF file (.pdf).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("CV file must be 10 MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const uploaded = await uploadViaSignedUrl({ bucket: "instructor-cvs", file });
      await apiFetch("/me/instructor-application/cv", {
        method: "PATCH",
        body: JSON.stringify({ cv_path: uploaded.path }),
      });
      const updated = await apiFetch<{ latest: InstructorApplication | null }>("/me/instructor-application");
      setLatest(updated.latest);
      setMsg("CV uploaded and attached to your application.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload CV.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  // Checks if an administrator has approved or rejected the application yet.
  async function handleRefreshStatus() {
    setRefreshing(true);
    setMsg("");
    setError("");
    try {
      const me = await apiFetch<Profile>("/me");
      if (me.status === "active") {
        router.push("/dashboard");
        router.refresh();
        return;
      }
      if (me.status === "rejected") {
        router.push("/rejected");
        router.refresh();
        return;
      }
      if (me.status === "suspended") {
        router.push("/suspended");
        router.refresh();
        return;
      }
      setMsg("Your application is still under review.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh status.");
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-6">
      <Flash msg={msg || undefined} error={error || undefined} />

      <div className="rounded-3xl border border-border bg-surface p-7 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Applicant</p>
            <h2 className="font-serif text-xl font-bold text-main">{profile.full_name}</h2>
            <p className="text-xs text-muted">{profile.email}</p>
          </div>
          <StatusBadge status={latest?.status ?? "pending"} />
        </div>

        {latest ? (
          <div className="grid gap-4 sm:grid-cols-2 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Institution</p>
              <p className="mt-1 font-medium text-main">{latest.institution}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Department</p>
              <p className="mt-1 font-medium text-main">{latest.department}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Qualifications</p>
              <p className="mt-1 text-main">{latest.qualifications}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Short Bio</p>
              <p className="mt-1 text-muted whitespace-pre-line">{latest.bio}</p>
            </div>
            {latest.reason && (
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">Reason for Teaching</p>
                <p className="mt-1 text-muted whitespace-pre-line">{latest.reason}</p>
              </div>
            )}
            <div className="sm:col-span-2 border-t border-border pt-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">CV Document (PDF)</p>
                {latest.cv_signed_url ? (
                  <a
                    href={latest.cv_signed_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                  >
                    View uploaded CV &rarr;
                  </a>
                ) : (
                  <p className="mt-1 text-xs text-muted">No CV attached yet (optional).</p>
                )}
              </div>

              <label className="cursor-pointer rounded-full border border-border bg-surface-2 px-4 py-2 text-xs font-semibold text-main hover:border-primary transition">
                {uploading ? "Uploading..." : latest.cv_path ? "Replace CV PDF" : "Upload CV PDF"}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={uploading}
                  onChange={handleCvUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">
            Your instructor account is waiting for administrator review.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-muted">
            {latest ? `Submitted ${formatDateTime(latest.created_at)}` : "Review in progress"}
          </p>
          <div className="flex items-center gap-3">
            <GlowButton type="button" variant="primary" size="sm" onClick={handleRefreshStatus} disabled={refreshing}>
              {refreshing ? "Checking..." : "Check status"}
            </GlowButton>
            <form action="/auth/signout" method="post">
              <button className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-semibold text-muted hover:border-danger/40 hover:text-danger transition">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </div>

      {history.length > 1 && (
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Previous Submissions</h3>
          <div className="space-y-2">
            {history.slice(1).map((item) => (
              <div key={item.id} className="flex items-center justify-between text-xs border-b border-border/50 pb-2 last:border-0">
                <div>
                  <span className="font-semibold text-main">{item.institution}</span>
                  <span className="text-muted"> &middot; {formatDateTime(item.created_at)}</span>
                  {item.review_note && <p className="text-muted mt-0.5">Note: {item.review_note}</p>}
                </div>
                <StatusBadge status={item.status} size="sm" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
