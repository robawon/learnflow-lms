"use client";

import React, { useState } from "react";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import GlowCard from "@/components/ui/GlowCard";
import { apiFetch } from "@/lib/api/client";
import { formatDay } from "@/lib/utils";
import type { Department } from "@/lib/types";
import type { AccountRequestSummary } from "./DeptAccountRequestsClient";
import {
  downloadCredentialsCsv,
  downloadCredentialsPdf,
  parseAccountRequestCsv,
  type CredentialSlip,
  type ParsedAccountRow,
} from "./credentialSlips";

const STATUS_STYLES: Record<string, string> = {
  pending: "border-warning/40 bg-warning-subtle text-warning",
  processing: "border-primary/40 bg-primary-subtle text-primary",
  completed: "border-success/40 bg-success-subtle text-success",
  partially_completed: "border-warning/40 bg-warning-subtle text-warning",
  rejected: "border-danger/40 bg-danger-subtle text-danger",
};

// Admin Account Requests queue & direct account generator with one-time CSV/PDF credential slips.
export default function AdminAccountRequestsClient({
  initialRequests,
  departments,
  provisioningConfigured,
  initialError,
}: {
  initialRequests: AccountRequestSummary[];
  departments: Department[];
  provisioningConfigured: boolean;
  initialError?: string;
}) {
  const [requests, setRequests] = useState<AccountRequestSummary[]>(initialRequests);
  const [slips, setSlips] = useState<CredentialSlip[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  // Direct batch generator state
  const [genRole, setGenRole] = useState<"student" | "instructor" | "department_head" | "admin">("student");
  const [genDeptId, setGenDeptId] = useState<string>(departments[0]?.id ?? "");
  const [genRows, setGenRows] = useState<ParsedAccountRow[]>([
    { full_name: "", contact_email: "", study_year: "", section: "" },
  ]);
  const [genBusy, setGenBusy] = useState(false);

  const [msg, setMsg] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(initialError);

  async function handleProcessRequest(reqItem: AccountRequestSummary) {
    setBusyId(reqItem.id);
    setMsg(undefined);
    setError(undefined);
    try {
      const result = await apiFetch<{
        request_id: string;
        status: string;
        created_count: number;
        skipped_count: number;
        failed_count: number;
        credentials: CredentialSlip[];
      }>(`/admin/account-requests/${reqItem.id}/process`, { method: "POST" });

      setRequests((prev) =>
        prev.map((r) =>
          r.id === reqItem.id
            ? {
                ...r,
                status: result.status,
                created_count: result.created_count,
                skipped_count: result.skipped_count,
                failed_count: result.failed_count,
              }
            : r
        )
      );
      if (result.credentials.length > 0) {
        setSlips(result.credentials);
      }
      setMsg(
        `Processed request: ${result.created_count} created, ${result.skipped_count} skipped, ${result.failed_count} failed. Download slips immediately — passwords are shown only once.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process request.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectRequest(reqId: string) {
    if (rejectNote.trim().length < 3) {
      setError("Enter a rejection reason (at least 3 characters).");
      return;
    }
    setBusyId(reqId);
    setMsg(undefined);
    setError(undefined);
    try {
      await apiFetch(`/admin/account-requests/${reqId}/reject`, {
        method: "POST",
        body: JSON.stringify({ note: rejectNote.trim() }),
      });
      setRequests((prev) =>
        prev.map((r) =>
          r.id === reqId ? { ...r, status: "rejected", review_note: rejectNote.trim() } : r
        )
      );
      setRejectingId(null);
      setRejectNote("");
      setMsg("Request rejected.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject request.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDirectCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseAccountRequestCsv(text);
    if (parsed.length === 0) {
      setError("No valid rows found in CSV.");
    } else {
      setGenRows(parsed);
      setMsg(`Loaded ${parsed.length} row(s) from ${file.name}.`);
    }
    e.target.value = "";
  }

  async function handleDirectGenerate(e: React.FormEvent) {
    e.preventDefault();
    const valid = genRows.filter((r) => r.full_name.trim().length >= 2);
    if (valid.length === 0) {
      setError("Add at least one person with a full name.");
      return;
    }
    setGenBusy(true);
    setMsg(undefined);
    setError(undefined);
    try {
      const res = await apiFetch<{
        created_count: number;
        skipped_count: number;
        failed_count: number;
        credentials: CredentialSlip[];
      }>("/admin/users/provision", {
        method: "POST",
        body: JSON.stringify({
          department_id: genDeptId || null,
          role: genRole,
          rows: valid.map((r) => ({
            full_name: r.full_name.trim(),
            contact_email: r.contact_email.trim() || null,
            study_year: r.study_year.trim() || null,
            section: r.section.trim() || null,
          })),
        }),
      });
      if (res.credentials.length > 0) {
        setSlips(res.credentials);
      }
      setGenRows([{ full_name: "", contact_email: "", study_year: "", section: "" }]);
      setMsg(
        `Generated ${res.created_count} account(s) (${res.skipped_count} skipped, ${res.failed_count} failed). Download the one-time slips below.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate accounts.");
    } finally {
      setGenBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Flash msg={msg} error={error} />

      {!provisioningConfigured && (
        <div className="rounded-[22px] border border-warning/40 bg-warning-subtle/60 px-5 py-3.5 text-sm text-main">
          <strong>Backend setup needed:</strong> Add <span className="font-mono text-xs font-semibold">SUPABASE_SERVICE_ROLE_KEY</span> to your backend environment variables (server-side only, never frontend) to enable account generation and ID-based login.
        </div>
      )}

      {/* One-time generated credentials banner (never stored in browser storage or DB) */}
      {slips.length > 0 && (
        <GlowCard glowColor="brown">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-lg font-bold text-main">
                One-time credential slips ({slips.length})
              </h2>
              <p className="mt-1 text-xs text-muted">
                These temporary passwords are held in memory only and will disappear when you leave or clear this panel.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <GlowButton
                type="button"
                variant="primary"
                size="sm"
                onClick={() => downloadCredentialsPdf(slips)}
              >
                Download PDF slips
              </GlowButton>
              <button
                type="button"
                onClick={() => downloadCredentialsCsv(slips)}
                className="btn-ghost py-1.5 px-3.5 text-xs"
              >
                Download CSV
              </button>
              <button
                type="button"
                onClick={() => setSlips([])}
                className="text-xs font-semibold text-muted hover:text-danger px-2"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border/70 text-muted uppercase">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">User ID</th>
                  <th className="py-2 pr-3">Login Email</th>
                  <th className="py-2">Temp Password</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {slips.map((s) => (
                  <tr key={s.user_id}>
                    <td className="py-2 pr-3 font-medium text-main">{s.full_name}</td>
                    <td className="py-2 pr-3 capitalize text-muted">{s.role.replace("_", " ")}</td>
                    <td className="py-2 pr-3 font-mono font-bold text-primary">{s.user_code}</td>
                    <td className="py-2 pr-3 font-mono text-muted">{s.login_email}</td>
                    <td className="py-2 font-mono font-bold text-danger">{s.temp_password}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlowCard>
      )}

      {/* Direct Account Generator */}
      <GlowCard glowColor="blue">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-bold text-main">Generate accounts directly</h2>
            <p className="mt-1 text-xs text-muted">
              Issue IDs and 12-character temporary passwords immediately (single entry or CSV batch).
            </p>
          </div>
          <label className="btn-ghost py-1.5 px-3.5 text-xs cursor-pointer">
            Import CSV
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleDirectCsv} />
          </label>
        </div>

        <form onSubmit={handleDirectGenerate} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                Role
              </label>
              <select
                value={genRole}
                onChange={(e) => setGenRole(e.target.value as typeof genRole)}
                className="input"
              >
                <option value="student">Student</option>
                <option value="instructor">Instructor</option>
                <option value="department_head">Department head</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                Department
              </label>
              <select
                value={genDeptId}
                onChange={(e) => setGenDeptId(e.target.value)}
                className="input"
              >
                <option value="">No department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Accounts ({genRows.length})
              </p>
              <button
                type="button"
                onClick={() =>
                  setGenRows((prev) =>
                    prev.length >= 200
                      ? prev
                      : [...prev, { full_name: "", contact_email: "", study_year: "", section: "" }]
                  )
                }
                className="text-xs font-semibold text-primary hover:underline"
              >
                + Add row
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {genRows.map((row, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-12 items-center">
                  <input
                    type="text"
                    value={row.full_name}
                    onChange={(e) =>
                      setGenRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, full_name: e.target.value } : r))
                      )
                    }
                    placeholder="Full name *"
                    required={idx === 0}
                    className="input sm:col-span-4 py-1.5 text-sm"
                  />
                  <input
                    type="email"
                    value={row.contact_email}
                    onChange={(e) =>
                      setGenRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, contact_email: e.target.value } : r))
                      )
                    }
                    placeholder="Contact email (optional)"
                    className="input sm:col-span-4 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    value={row.study_year}
                    onChange={(e) =>
                      setGenRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, study_year: e.target.value } : r))
                      )
                    }
                    placeholder="Year"
                    className="input sm:col-span-2 py-1.5 text-sm"
                  />
                  <div className="sm:col-span-2 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={row.section}
                      onChange={(e) =>
                        setGenRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, section: e.target.value } : r))
                        )
                      }
                      placeholder="Sec"
                      className="input py-1.5 text-sm"
                    />
                    {genRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setGenRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-lg px-2 py-1.5 text-xs text-muted hover:text-danger"
                      >
                        &times;
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <GlowButton type="submit" variant="primary" size="md" disabled={genBusy || !provisioningConfigured}>
            {genBusy ? "Generating..." : "Generate accounts"}
          </GlowButton>
        </form>
      </GlowCard>

      {/* Department Head Requests Queue */}
      <div className="overflow-hidden rounded-[24px] border border-border bg-surface shadow-sm">
        <div className="border-b border-border/70 px-5 py-4">
          <h2 className="font-sans text-lg font-bold text-main">
            Department Head Requests ({requests.length})
          </h2>
        </div>
        <div className="divide-y divide-border/70">
          {requests.map((reqItem) => {
            const isPending = reqItem.status === "pending" || reqItem.status === "partially_completed";
            const isBusy = busyId === reqItem.id;
            return (
              <div key={reqItem.id} className="px-5 py-4 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-main">
                        {reqItem.departments?.name ?? "Department"} ({reqItem.departments?.code ?? "—"})
                      </span>
                      <span className="text-xs text-muted capitalize">
                        &middot; {reqItem.role.replace("_", " ")}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          STATUS_STYLES[reqItem.status] ?? "border-border text-muted"
                        }`}
                      >
                        {reqItem.status.replace("_", " ")}
                      </span>
                      <span className="text-xs text-muted tabular-nums">
                        {reqItem.row_count ?? 0} row(s)
                      </span>
                    </div>
                    <p className="text-xs text-muted mt-0.5">
                      Submitted {formatDay(reqItem.created_at)}
                      {reqItem.note ? ` · ${reqItem.note}` : ""}
                    </p>
                    {reqItem.review_note && (
                      <p className="text-xs text-danger mt-1">Note: {reqItem.review_note}</p>
                    )}
                  </div>

                  {isPending && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <GlowButton
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={isBusy || !provisioningConfigured}
                        onClick={() => handleProcessRequest(reqItem)}
                      >
                        {isBusy ? "Generating..." : "Generate Accounts"}
                      </GlowButton>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingId(rejectingId === reqItem.id ? null : reqItem.id);
                          setRejectNote("");
                        }}
                        className="rounded-full border border-danger/30 bg-danger-subtle px-3.5 py-1.5 text-xs font-semibold text-danger hover:bg-danger hover:text-white"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>

                {rejectingId === reqItem.id && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
                    <input
                      type="text"
                      value={rejectNote}
                      onChange={(e) => setRejectNote(e.target.value)}
                      placeholder="Reason for rejecting this request..."
                      className="input flex-1 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleRejectRequest(reqItem.id)}
                      className="rounded-full bg-danger px-4 py-1.5 text-xs font-semibold text-white"
                    >
                      Confirm Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {requests.length === 0 && (
            <p className="p-8 text-center text-sm text-muted">No department-head requests yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
