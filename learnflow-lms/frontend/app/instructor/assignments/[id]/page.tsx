import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import type { AssignmentDetail, SubmissionWithStudent } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { gradeSubmission } from "@/modules/lms/actions/assignments";

// Grading page for one assignment: loads assignment and paginated submissions with signed file URLs from Express.
export default async function GradeAssignment({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { msg?: string; error?: string; page?: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const page = Math.max(1, Number(searchParams.page ?? 1) || 1);

  let assignment: AssignmentDetail;
  try {
    assignment = await serverApiFetch<AssignmentDetail>(`/assignments/${params.id}`, { token });
  } catch {
    notFound();
  }

  const { data: submissions, meta } = await serverApiFetchPaginated<SubmissionWithStudent>(
    `/assignments/${params.id}/submissions?page=${page}&pageSize=20`,
    { token }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/instructor/courses/${assignment.course_id}/assignments`}
          className="text-sm font-medium text-primary hover:underline"
        >
          &larr; Back to assignments
        </Link>
        <Link
          href={`/instructor/courses/${assignment.course_id}/gradebook`}
          className="text-sm font-medium text-primary hover:underline"
        >
          Course Gradebook &rarr;
        </Link>
      </div>

      <div>
        <h1 className="text-2xl font-semibold text-main">{assignment.title}</h1>
        <p className="text-sm text-muted">
          Due {formatDateTime(assignment.due_at)} &middot; max {assignment.max_score ?? 100} points &middot;{" "}
          {meta.total} submission(s)
        </p>
      </div>

      <Flash msg={searchParams.msg} error={searchParams.error} />

      {submissions.map((s) => {
        const late = new Date(s.submitted_at) > new Date(assignment.due_at);
        return (
          <div key={s.id} className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-medium text-main">{s.profiles?.full_name ?? "Unknown student"}</h2>
                {s.profiles?.email && <p className="text-xs text-muted">{s.profiles.email}</p>}
              </div>
              <p className="text-xs text-muted">
                Submitted {formatDateTime(s.submitted_at)}
                {late && <span className="badge ml-2 bg-danger-subtle text-danger">Late</span>}
              </p>
            </div>
            {s.text_answer && (
              <p className="whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-sm text-main">
                {s.text_answer}
              </p>
            )}
            {s.url && (
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Download submitted file &rarr;
              </a>
            )}

            <form
              action={gradeSubmission}
              className="flex flex-wrap items-end gap-2 border-t border-border/60 pt-3"
            >
              <input type="hidden" name="assignment_id" value={assignment.id} />
              <input type="hidden" name="submission_id" value={s.id} />
              <label className="text-sm font-medium text-main">
                Score
                <input
                  name="score"
                  type="number"
                  step="0.5"
                  min={0}
                  max={assignment.max_score ?? 100}
                  defaultValue={s.score ?? ""}
                  required
                  className="input mt-1 w-28"
                />
              </label>
              <label className="min-w-[200px] flex-1 text-sm font-medium text-main">
                Feedback
                <input name="feedback" defaultValue={s.feedback ?? ""} className="input mt-1" />
              </label>
              <button className="btn">{s.score === null ? "Save grade" : "Update grade"}</button>
            </form>
          </div>
        );
      })}
      {submissions.length === 0 && <p className="text-muted">No submissions yet.</p>}

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted pt-2">
          <span>
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            {meta.page > 1 && (
              <Link
                href={`/instructor/assignments/${assignment.id}?page=${meta.page - 1}`}
                className="btn-ghost text-xs"
              >
                &larr; Previous
              </Link>
            )}
            {meta.page < meta.totalPages && (
              <Link
                href={`/instructor/assignments/${assignment.id}?page=${meta.page + 1}`}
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
