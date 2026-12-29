import Link from "next/link";
import { redirect } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import LoadErrorBanner from "@/components/ui/LoadErrorBanner";
import StatusBadge from "@/components/ui/StatusBadge";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import type { MyAssignmentItem } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Computes the student's assignment status badge: graded, submitted, overdue, or pending.
function statusOf(dueAt: string, submission?: { score: number | null } | null) {
  if (submission) return submission.score !== null ? "graded" : "submitted";
  return new Date(dueAt) < new Date() ? "overdue" : "pending";
}

// Student assignments page: lists assignments from enrolled courses via Express GET /me/assignments.
export default async function StudentAssignments({
  searchParams,
}: {
  searchParams: { q?: string; page?: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const page = Math.max(1, Number(searchParams.page ?? 1) || 1);
  const q = searchParams.q?.trim() ?? "";

  const params = new URLSearchParams({
    page: String(page),
    pageSize: "20",
  });
  if (q) params.set("q", q);

  let result;
  try {
    result = await serverApiFetchPaginated<MyAssignmentItem>(`/me/assignments?${params.toString()}`, { token });
    if (!Array.isArray(result.data) || !result.meta) throw new Error("Invalid API response");
  } catch (error) {
    console.error("Failed to load assignments", error);
    return (
      <div className="space-y-6">
        <PageHeader title="Assignments" subtitle="Everything due across your enrolled courses." action={<Link href="/student/grades" className="btn-ghost text-sm">View grades &rarr;</Link>} />
        <LoadErrorBanner resource="assignments" />
      </div>
    );
  }
  const { data: assignments, meta } = result;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assignments"
        subtitle="Everything due across your enrolled courses."
        action={
          <Link href="/student/grades" className="btn-ghost text-sm">
            View grades &rarr;
          </Link>
        }
      />

      <form className="flex flex-wrap gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search assignments by title..."
          className="input max-w-sm"
        />
        <button type="submit" className="btn-ghost">
          Filter
        </button>
      </form>

      <div className="space-y-3">
        {assignments.map((a) => {
          const status = statusOf(a.due_at, a.my_submission);
          return (
            <Link
              key={a.id}
              href={`/student/assignments/${a.id}`}
              className="card flex flex-wrap items-center justify-between gap-3 transition hover:border-primary/40"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {a.courses?.title ?? "Course"}
                </p>
                <h2 className="font-semibold text-main">{a.title}</h2>
                <p className="text-sm text-muted">Due {formatDateTime(a.due_at)}</p>
              </div>
              <div className="text-right">
                <StatusBadge status={status} />
                {a.my_submission?.score != null && (
                  <p className="mt-1 text-sm font-semibold text-main">
                    {a.my_submission.score} / {a.max_score ?? 100}
                  </p>
                )}
              </div>
            </Link>
          );
        })}
        {assignments.length === 0 && (
          <p className="text-muted">
            No assignments found. They appear here when you enroll in courses with coursework.
          </p>
        )}
      </div>

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted pt-2">
          <span>
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            {meta.page > 1 && (
              <Link
                href={`/student/assignments?${new URLSearchParams({ q, page: String(meta.page - 1) }).toString()}`}
                className="btn-ghost text-xs"
              >
                &larr; Previous
              </Link>
            )}
            {meta.page < meta.totalPages && (
              <Link
                href={`/student/assignments?${new URLSearchParams({ q, page: String(meta.page + 1) }).toString()}`}
                className="btn-ghost text-xs"
              >
                Next &rarr;
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
