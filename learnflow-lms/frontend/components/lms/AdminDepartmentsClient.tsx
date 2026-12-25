"use client";

import React, { useState } from "react";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import GlowCard from "@/components/ui/GlowCard";
import { apiFetch } from "@/lib/api/client";
import { formatDay } from "@/lib/utils";
import type { Department } from "@/lib/types";

// Admin Departments management view built with existing LearnFlow cards and form styles.
export default function AdminDepartmentsClient({
  initialDepartments,
  initialError,
}: {
  initialDepartments: Department[];
  initialError?: string;
}) {
  const [departments, setDepartments] = useState<Department[]>(initialDepartments);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(initialError);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    setBusy(true);
    setMsg(undefined);
    setError(undefined);
    try {
      const created = await apiFetch<Department>("/admin/departments", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), code: code.trim().toUpperCase() }),
      });
      setDepartments((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      );
      setName("");
      setCode("");
      setMsg(`Created department "${created.name}" (${created.code}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create department.");
    } finally {
      setBusy(false);
    }
  }

  function startEdit(dept: Department) {
    setEditingId(dept.id);
    setEditName(dept.name);
    setEditCode(dept.code);
    setMsg(undefined);
    setError(undefined);
  }

  async function handleSaveEdit(deptId: string) {
    if (!editName.trim() || !editCode.trim()) return;
    setBusy(true);
    setMsg(undefined);
    setError(undefined);
    try {
      const updated = await apiFetch<Department>(`/admin/departments/${deptId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editName.trim(), code: editCode.trim().toUpperCase() }),
      });
      setDepartments((prev) =>
        prev
          .map((d) => (d.id === deptId ? updated : d))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      setEditingId(null);
      setMsg(`Updated department "${updated.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update department.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(dept: Department) {
    setBusy(true);
    setMsg(undefined);
    setError(undefined);
    try {
      await apiFetch(`/admin/departments/${dept.id}`, { method: "DELETE" });
      setDepartments((prev) => prev.filter((d) => d.id !== dept.id));
      setMsg(`Deleted department "${dept.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete department.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Flash msg={msg} error={error} />

      <GlowCard glowColor="blue">
        <h2 className="font-serif text-lg font-bold text-main">Add department</h2>
        <p className="mt-1 text-xs text-muted">
          Create an academic department to scope department heads, courses, and account requests.
        </p>

        <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-6">
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Department name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Software Engineering"
              required
              minLength={2}
              className="input"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">
              Code
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="SE"
              required
              minLength={2}
              maxLength={16}
              className="input font-mono uppercase"
            />
          </div>
          <div className="sm:col-span-3">
            <GlowButton type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
              {busy ? "Saving..." : "Create department"}
            </GlowButton>
          </div>
        </form>
      </GlowCard>

      <div className="overflow-hidden rounded-[24px] border border-border bg-surface shadow-sm">
        <div className="border-b border-border/70 px-5 py-4">
          <h2 className="font-sans text-lg font-bold text-main">
            Departments ({departments.length})
          </h2>
          <p className="text-xs text-muted">
            Existing users and courses default to Computer Science (CS) until reassigned.
          </p>
        </div>

        <div className="divide-y divide-border/70">
          {departments.map((dept) => {
            const isEditing = editingId === dept.id;
            return (
              <div
                key={dept.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4"
              >
                {isEditing ? (
                  <div className="flex flex-1 flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="input max-w-xs py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      value={editCode}
                      onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                      className="input max-w-[140px] py-1.5 font-mono text-sm uppercase"
                    />
                    <GlowButton
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleSaveEdit(dept.id)}
                    >
                      Save
                    </GlowButton>
                    <button
                      type="button"
                      className="btn-ghost py-1.5 px-3 text-xs"
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <p className="font-semibold text-sm text-main">{dept.name}</p>
                        <span className="font-mono text-xs font-semibold text-primary">
                          {dept.code}
                        </span>
                      </div>
                      <p className="text-xs text-muted mt-0.5 tabular-nums">
                        Created {formatDay(dept.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <GlowButton
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => startEdit(dept)}
                      >
                        Edit
                      </GlowButton>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(dept)}
                        className="rounded-full border border-danger/30 bg-danger-subtle px-3.5 py-1.5 text-xs font-semibold text-danger transition hover:bg-danger hover:text-white disabled:opacity-60"
                      >
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {departments.length === 0 && (
            <p className="p-8 text-center text-sm text-muted">
              No departments found yet. Run{" "}
              <span className="font-mono text-xs">supabase/17_departments_profile_fields_and_audit.sql</span>{" "}
              in Supabase SQL Editor or create one above.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
