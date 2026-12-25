"use client";

import React, { useState } from "react";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import GlowCard from "@/components/ui/GlowCard";
import { apiFetch } from "@/lib/api/client";
import { formatDay } from "@/lib/utils";
import {
  downloadAccountRequestTemplate,
  parseAccountRequestCsv,
  type ParsedAccountRow,
} from "./credentialSlips";

export interface AccountRequestSummary {
  id: string;
  department_id: string;
  role: string;
  status: string;
  note: string | null;
  review_note: string | null;
  created_at: string;
  row_count?: number;
  created_count?: number;
  skipped_count?: number;
  failed_count?: number;
  departments?: { id: string; name: string; code: string } | null;
}

const STATUS_STYLES: Record<string, string> = {
  pending: "border-warning/40 bg-warning-subtle text-warning",
  processing: "border-primary/40 bg-primary-subtle text-primary",
  completed: "border-success/40 bg-success-subtle text-success",
  partially_completed: "border-warning/40 bg-warning-subtle text-warning",
  rejected: "border-danger/40 bg-danger-subtle text-danger",
};

// Department Head Account Requests client view: CSV upload, template download, manual rows, and request history.
export default function DeptAccountRequestsClient({
  initialRequests,
  initialError,
  departmentAssigned,
}: {
  initialRequests: AccountRequestSummary[];
  initialError?: string;
  departmentAssigned: boolean;
}) {
  const [requests, setRequests] = useState<AccountRequestSummary[]>(initialRequests);
  const [role, setRole] = useState<"student" | "instructor">("student");
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<ParsedAccountRow[]>([
    { full_name: "", contact_email: "", study_year: "", section: "" },
  ]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(initialError);

  function addRow() {
    if (rows.length >= 200) return;
    setRows((prev) => [...prev, { full_name: "", contact_email: "", study_year: "", section: "" }]);
  }

  function removeRow(index: number) {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  }

  function updateRow(index: number, field: keyof ParsedAccountRow, value: string) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(undefined);
    setMsg(undefined);

    if (file.size > 1024 * 1024) {
      setError("CSV file must be smaller than 1 MB.");
      e.target.value = "";
      return;
    }

    const text = await file.text();
    const parsed = parseAccountRequestCsv(text);
    if (parsed.length === 0) {
      setError("No valid rows found in CSV. Expected columns: full_name, contact_email, study_year, section.");
      e.target.value = "";
      return;
    }
    setRows(parsed);
    setMsg(`Loaded ${parsed.length} row(s) from ${file.name}. Review and submit below.`);
    e.target.value = "";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(undefined);
    setError(undefined);

    const validRows = rows.filter((r) => r.full_name.trim().length >= 2);
    if (validRows.length === 0) {
      setError("Add at least one person with a full name.");
      return;
    }

    setBusy(true);
    try {
      const created = await apiFetch<AccountRequestSummary>("/department-head/account-requests", {
        method: "POST",
        body: JSON.stringify({
          role,
          note: note.trim() || null,
          rows: validRows.map((r) => ({
            full_name: r.full_name.trim(),
            contact_email: r.contact_email.trim() || null,
            study_year: r.study_year.trim() || null,
            section: r.section.trim() || null,
          })),
        }),
      });
      setRequests((prev) => [{ ...created, row_count: validRows.length, created_count: 0 }, ...prev]);
      setNote("");
      setRows([{ full_name: "", contact_email: "", study_year: "", section: "" }]);
      setMsg(`Submitted account request for ${validRows.length} ${role}(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit account request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Flash msg={msg} error={error} />

      {!departmentAssigned && (
        <div className="rounded-[22px] border border-warning/40 bg-warning-subtle/60 px-5 py-3.5 text-sm text-main">
          Your account is not assigned to a department yet. Ask an administrator to assign your department before submitting requests.
        </div>
      )}

      <GlowCard glowColor="blue">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-bold text-main">New account request</h2>
            <p className="mt-1 text-xs text-muted">
              Add students or instructors manually or upload a CSV file (up to 200 rows per request).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadAccountRequestTemplate}
              className="btn-ghost py-1.5 px-3.5 text-xs"
            >
              Download CSV template
            </button>
            <label className="btn-ghost py-1.5 px-3.5 text-xs cursor-pointer">
              Upload CSV
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvUpload} />
            </label>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                Account role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "student" | "instructor")}
                className="input"
              >
                <option value="student">Students</option>
                <option value="instructor">Instructors</option>
              </select>
            </div>
            <div className="sm:col-span-8">
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                Note for administrator (optional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Fall 2026 Year 1 Section A intake"
                className="input"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                People ({rows.length})
              </p>
              <button
                type="button"
                onClick={addRow}
                disabled={rows.length >= 200}
                className="text-xs font-semibold text-primary hover:underline"
              >
                + Add row
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
              {rows.map((row, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-12 items-center">
                  <input
                    type="text"
                    value={row.full_name}
                    onChange={(e) => updateRow(idx, "full_name", e.target.value)}
                    placeholder="Full name *"
                    required={idx === 0}
                    className="input sm:col-span-4 py-1.5 text-sm"
                  />
                  <input
                    type="email"
                    value={row.contact_email}
                    onChange={(e) => updateRow(idx, "contact_email", e.target.value)}
                    placeholder="Contact email (optional)"
                    className="input sm:col-span-4 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    value={row.study_year}
                    onChange={(e) => updateRow(idx, "study_year", e.target.value)}
                    placeholder="Year"
                    className="input sm:col-span-2 py-1.5 text-sm"
                  />
                  <div className="sm:col-span-2 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={row.section}
                      onChange={(e) => updateRow(idx, "section", e.target.value)}
                      placeholder="Sec"
                      className="input py-1.5 text-sm"
                    />
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        aria-label="Remove row"
                        className="rounded-lg px-2 py-1.5 text-xs font-semibold text-muted hover:bg-danger/10 hover:text-danger"
                      >
                        &times;
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <GlowButton
            type="submit"
            variant="primary"
            size="md"
            disabled={busy || !departmentAssigned}
          >
            {busy ? "Submitting..." : `Submit request (${rows.filter((r) => r.full_name.trim()).length})`}
          </GlowButton>
        </form>
      </GlowCard>

      <div className="overflow-hidden rounded-[24px] border border-border bg-surface shadow-sm">
        <div className="border-b border-border/70 px-5 py-4">
          <h2 className="font-sans text-lg font-bold text-main">
            Submitted Requests ({requests.length})
          </h2>
        </div>

        <div className="divide-y divide-border/70">
          {requests.map((req) => (
            <div
              key={req.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-main capitalize">
                    {req.role.replace("_", " ")} batch
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                      STATUS_STYLES[req.status] ?? "border-border text-muted"
                    }`}
                  >
                    {req.status.replace("_", " ")}
                  </span>
                  <span className="text-xs text-muted tabular-nums">
                    {req.row_count ?? 0} row(s)
                  </span>
                </div>
                <p className="text-xs text-muted mt-0.5">
                  Submitted {formatDay(req.created_at)}
                  {req.note ? ` · ${req.note}` : ""}
                </p>
                {req.review_note && (
                  <p className="text-xs text-danger mt-1">Admin note: {req.review_note}</p>
                )}
              </div>
              {(req.created_count ?? 0) > 0 && (
                <p className="text-xs font-semibold text-success tabular-nums shrink-0">
                  {req.created_count} created
                  {(req.skipped_count ?? 0) > 0 ? `, ${req.skipped_count} skipped` : ""}
                </p>
              )}
            </div>
          ))}
          {requests.length === 0 && (
            <p className="p-8 text-center text-sm text-muted">No account requests submitted yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
