"use client";

import React, { useState } from "react";
import Flash from "@/components/ui/Flash";
import { apiFetchPaginated } from "@/lib/api/client";
import { formatDay } from "@/lib/utils";
import type { AuditLogEntry, PaginationMeta } from "@/lib/types";

// Read-only admin audit log viewer built with existing LearnFlow table styling.
export default function AdminAuditLogClient({
  initialEntries,
  initialMeta,
  initialError,
}: {
  initialEntries: AuditLogEntry[];
  initialMeta: PaginationMeta;
  initialError?: string;
}) {
  const [entries, setEntries] = useState<AuditLogEntry[]>(initialEntries);
  const [meta, setMeta] = useState<PaginationMeta>(initialMeta);
  const [q, setQ] = useState("");
  const [entityType, setEntityType] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>(initialError);

  async function load(page = 1, nextQ = q, nextEntity = entityType) {
    setLoading(true);
    setError(undefined);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(meta.pageSize || 50),
      });
      if (nextQ.trim()) params.set("q", nextQ.trim());
      if (nextEntity.trim()) params.set("entityType", nextEntity.trim());
      const res = await apiFetchPaginated<AuditLogEntry>(`/admin/audit-log?${params.toString()}`);
      setEntries(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load audit log.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <Flash error={error} />

      <div className="overflow-hidden rounded-[24px] border border-border bg-surface shadow-sm">
        <div className="border-b border-border/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-sans text-lg font-bold text-main">Audit Log</h2>
              <p className="text-xs text-muted tabular-nums">
                {meta.total} recorded event{meta.total === 1 ? "" : "s"}
              </p>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => load(meta.page)}
              className="btn-ghost py-1.5 px-4 text-xs"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void load(1);
            }}
            className="grid gap-2.5 sm:grid-cols-12 items-center"
          >
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search action or entity ID..."
              className="sm:col-span-6 rounded-full border border-border bg-bg py-2 px-4 text-sm text-main placeholder-muted/70 focus:border-primary focus:outline-none"
            />
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value)}
              className="sm:col-span-4 rounded-full border border-border bg-bg px-4 py-2 text-sm text-main focus:border-primary focus:outline-none"
            >
              <option value="">All entities</option>
              <option value="profile">Profile</option>
              <option value="department">Department</option>
              <option value="course">Course</option>
              <option value="account_request">Account request</option>
            </select>
            <button type="submit" disabled={loading} className="btn sm:col-span-2 w-full py-2 text-sm">
              Filter
            </button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border/70 bg-surface-2/40 text-xs font-semibold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-5 py-3">Time</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Entity</th>
                <th className="px-5 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-surface-2/30">
                  <td className="whitespace-nowrap px-5 py-3 text-xs text-muted tabular-nums">
                    {formatDay(entry.created_at)}
                  </td>
                  <td className="px-5 py-3 text-xs text-main">
                    {entry.actor?.full_name ?? "System"}
                    {entry.actor?.user_code && (
                      <span className="ml-1.5 font-mono text-[11px] text-primary">
                        {entry.actor.user_code}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs font-semibold text-primary">
                    {entry.action}
                  </td>
                  <td className="px-5 py-3 text-xs text-muted">
                    {entry.entity_type}
                    {entry.entity_id && (
                      <span className="ml-1 font-mono text-[11px]">
                        ({entry.entity_id.slice(0, 8)})
                      </span>
                    )}
                  </td>
                  <td className="max-w-xs truncate px-5 py-3 font-mono text-[11px] text-muted">
                    {Object.keys(entry.metadata ?? {}).length > 0
                      ? JSON.stringify(entry.metadata)
                      : "—"}
                  </td>
                </tr>
              ))}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-sm text-muted">
                    No audit events recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between px-1 text-sm text-muted">
          <span className="tabular-nums">
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            {meta.page > 1 && (
              <button
                type="button"
                disabled={loading}
                onClick={() => load(meta.page - 1)}
                className="btn-ghost text-xs py-1.5 px-4"
              >
                &larr; Previous
              </button>
            )}
            {meta.page < meta.totalPages && (
              <button
                type="button"
                disabled={loading}
                onClick={() => load(meta.page + 1)}
                className="btn-ghost text-xs py-1.5 px-4"
              >
                Next &rarr;
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
