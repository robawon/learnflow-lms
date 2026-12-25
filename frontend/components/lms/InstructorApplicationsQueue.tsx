"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch, apiFetchPaginated } from "@/lib/api/client";
import type { InstructorApplication, PaginationMeta } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

type StatusFilter = "pending" | "approved" | "rejected" | "all";

// Interactive Admin review queue for instructor applications with filtering, CV preview link, and atomic approve/reject controls.
export default function InstructorApplicationsQueue({
  initialItems,
  initialMeta,
}: {
  initialItems: InstructorApplication[];
  initialMeta: PaginationMeta & { pendingCount?: number };
}) {
  const router = useRouter();
  const [items, setItems] = useState<InstructorApplication[]>(initialItems);
  const [meta, setMeta] = useState<PaginationMeta & { pendingCount?: number }>(initialMeta);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(initialItems[0]?.id ?? null);
  const [selectedDetail, setSelectedDetail] = useState<InstructorApplication | null>(initialItems[0] ?? null);

  const [reviewNote, setReviewNote] = useState("");
  const [loadingList, setLoadingList] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  // Loads paginated applications for the chosen status filter, search term, and page.
  async function loadQueue(nextStatus: StatusFilter, nextSearch: string, nextPage: number) {
    setLoadingList(true);
    setError("");
    try {
      const qs = new URLSearchParams({
        status: nextStatus,
        page: String(nextPage),
        pageSize: "20",
        ...(nextSearch.trim() ? { q: nextSearch.trim() } : {}),
      }).toString();

      const res = await apiFetchPaginated<InstructorApplication, PaginationMeta & { pendingCount?: number }>(
        `/admin/instructor-applications?${qs}`
      );
      setItems(res.data);
      setMeta(res.meta);
      const nextSelected = res.data.find((x) => x.id === selectedId) ?? res.data[0] ?? null;
      setSelectedId(nextSelected?.id ?? null);
      setSelectedDetail(nextSelected);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load applications.");
    } finally {
      setLoadingList(false);
    }
  }

  // Loads fresh detail (including signed CV URL) when clicking a row.
  async function handleSelect(item: InstructorApplication) {
    setSelectedId(item.id);
    setSelectedDetail(item);
    setReviewNote("");
    try {
      const detail = await apiFetch<InstructorApplication>(`/admin/instructor-applications/${item.id}`);
      setSelectedDetail(detail);
    } catch {
      // Keep list row data if detail refresh fails.
    }
  }

  useEffect(() => {
    setItems(initialItems);
    setMeta(initialMeta);
  }, [initialItems, initialMeta]);

  // Approves or rejects the selected instructor application atomically.
  async function handleReview(decision: "approved" | "rejected") {
    if (!selectedDetail) return;
    setMsg("");
    setError("");

    if (decision === "rejected" && reviewNote.trim().length < 3) {
      setError("Please enter a short reason when rejecting an application.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/admin/instructor-applications/${selectedDetail.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision,
          note: reviewNote.trim() || null,
        }),
      });
      setReviewNote("");
      setMsg(
        decision === "approved"
          ? `${selectedDetail.applicant?.full_name ?? "Applicant"} has been approved as an instructor.`
          : "Application was rejected and the applicant has been notified."
      );
      await loadQueue(statusFilter, search, page);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit review decision.");
    } finally {
      setSubmitting(false);
    }
  }

  const tabs: Array<{ key: StatusFilter; label: string }> = [
    { key: "pending", label: `Pending (${meta.pendingCount ?? 0})` },
    { key: "approved", label: "Approved" },
    { key: "rejected", label: "Rejected" },
    { key: "all", label: "All History" },
  ];

  return (
    <div className="space-y-6">
      <Flash msg={msg || undefined} error={error || undefined} />

      {/* Filter tabs + search bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                  void loadQueue(tab.key, search, 1);
                }}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-cta text-cta-fg shadow-sm"
                    : "border border-border bg-surface text-muted hover:border-primary/40 hover:text-main"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            void loadQueue(statusFilter, search, 1);
          }}
          className="flex items-center gap-2"
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search institution or department..."
            className="input h-9 w-64 text-xs"
          />
          <button type="submit" className="btn-ghost h-9 text-xs">
            Search
          </button>
        </form>
      </div>

      {/* Queue + detail split view */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Application list */}
        <div className="lg:col-span-5 rounded-3xl border border-border bg-surface overflow-hidden shadow-sm">
          <div className="border-b border-border bg-surface-2/40 px-5 py-3.5 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Applications ({meta.total})
            </span>
            {loadingList && <span className="text-xs text-primary">Loading...</span>}
          </div>

          <div className="divide-y divide-border max-h-[540px] overflow-y-auto">
            {items.map((item) => {
              const isSelected = selectedDetail?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleSelect(item)}
                  className={`w-full text-left p-4 transition hover:bg-surface-2/60 ${
                    isSelected ? "bg-primary-subtle/60 ring-1 ring-inset ring-primary/30" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-main truncate">
                        {item.applicant?.full_name ?? "Applicant"}
                      </p>
                      <p className="text-xs text-muted truncate">
                        {item.institution} &middot; {item.department}
                      </p>
                    </div>
                    <StatusBadge status={item.status} size="sm" />
                  </div>
                  <p className="mt-2 text-[11px] text-muted">
                    Applied {formatDateTime(item.created_at)}
                  </p>
                </button>
              );
            })}

            {items.length === 0 && (
              <div className="p-8 text-center text-sm text-muted">
                No instructor applications match this filter.
              </div>
            )}
          </div>

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs">
              <button
                type="button"
                disabled={page <= 1 || loadingList}
                onClick={() => {
                  const prev = Math.max(1, page - 1);
                  setPage(prev);
                  void loadQueue(statusFilter, search, prev);
                }}
                className="btn-ghost px-3 py-1 disabled:opacity-40"
              >
                &larr; Prev
              </button>
              <span className="text-muted">
                Page {meta.page} of {meta.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= meta.totalPages || loadingList}
                onClick={() => {
                  const next = Math.min(meta.totalPages, page + 1);
                  setPage(next);
                  void loadQueue(statusFilter, search, next);
                }}
                className="btn-ghost px-3 py-1 disabled:opacity-40"
              >
                Next &rarr;
              </button>
            </div>
          )}
        </div>

        {/* Right: Detail & review controls */}
        <div className="lg:col-span-7">
          {selectedDetail ? (
            <div className="rounded-3xl border border-border bg-surface p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div>
                  <h2 className="font-serif text-2xl font-bold text-main">
                    {selectedDetail.applicant?.full_name ?? "Instructor Applicant"}
                  </h2>
                  <p className="text-xs text-muted mt-0.5">
                    {selectedDetail.applicant?.email} &middot; Submitted {formatDateTime(selectedDetail.created_at)}
                  </p>
                </div>
                <StatusBadge status={selectedDetail.status} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2 text-sm">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">Institution</p>
                  <p className="mt-1 font-medium text-main">{selectedDetail.institution}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">Department</p>
                  <p className="mt-1 font-medium text-main">{selectedDetail.department}</p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">Field & Qualifications</p>
                  <p className="mt-1 text-main">{selectedDetail.qualifications}</p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">Bio</p>
                  <p className="mt-1 text-muted whitespace-pre-line">{selectedDetail.bio}</p>
                </div>
                {selectedDetail.reason && (
                  <div className="sm:col-span-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted">Reason for Teaching</p>
                    <p className="mt-1 text-muted whitespace-pre-line">{selectedDetail.reason}</p>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">Curriculum Vitae (CV)</p>
                  {selectedDetail.cv_signed_url ? (
                    <a
                      href={selectedDetail.cv_signed_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary-subtle px-4 py-1.5 text-xs font-semibold text-primary hover:bg-cta hover:text-cta-fg hover:border-transparent transition"
                    >
                      Open CV PDF &rarr;
                    </a>
                  ) : (
                    <p className="mt-1 text-xs text-muted">No CV uploaded.</p>
                  )}
                </div>
              </div>

              {selectedDetail.status === "pending" ? (
                <div className="border-t border-border pt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                      Review Note (required to reject, optional to approve)
                    </label>
                    <textarea
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      rows={2}
                      placeholder="Add feedback or verification notes for the applicant..."
                      className="input"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <GlowButton
                      type="button"
                      variant="primary"
                      size="md"
                      disabled={submitting}
                      onClick={() => void handleReview("approved")}
                    >
                      {submitting ? "Processing..." : "Approve Instructor"}
                    </GlowButton>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleReview("rejected")}
                      className="rounded-full border border-danger/30 bg-danger-subtle px-5 py-2.5 text-xs font-semibold text-danger hover:bg-danger hover:text-white transition disabled:opacity-50"
                    >
                      Reject Application
                    </button>
                  </div>
                </div>
              ) : (
                <div className="border-t border-border pt-4 text-xs text-muted space-y-1">
                  <p>
                    Reviewed {selectedDetail.reviewed_at ? formatDateTime(selectedDetail.reviewed_at) : ""}
                    {selectedDetail.reviewer ? ` by ${selectedDetail.reviewer.full_name}` : ""}
                  </p>
                  {selectedDetail.review_note && (
                    <p className="text-main">
                      <span className="font-semibold">Decision note:</span> {selectedDetail.review_note}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-border bg-surface p-12 text-center text-sm text-muted">
              Select an application on the left to inspect credentials and make a decision.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
