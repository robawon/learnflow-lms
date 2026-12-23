import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import { getServerAccessToken, serverApiFetchRaw } from "@/lib/api/server";
import type { CourseAssignmentItem, PaginationMeta } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { createAssignment, deleteAssignment, updateAssignment } from "@/modules/lms/actions/assignments";

interface CourseAssignmentsResponse {
  course: { id: string; title: string };
  data: CourseAssignmentItem[];
  meta: PaginationMeta;
}

// Formats an ISO timestamp for an HTML datetime-local input value.
function toDateTimeLocal(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Instructor page for a course's assignments: lists, creates, edits, deletes assignments via Express API.
export default async function CourseAssignments({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { msg?: string; error?: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let result: CourseAssignmentsResponse;
  try {
    result = await serverApiFetchRaw<CourseAssignmentsResponse>(
      `/courses/${params.id}/assignments?page=1&pageSize=50`,
      { token }
    );
  } catch {
    notFound();
  }

  if (!result?.course) notFound();
  const { course, data: assignments = [] } = result;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/instructor/courses/${course.id}`} className="text-sm font-medium text-primary hover:underline">
            &larr; Back to {course.title}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-main">Assignments</h1>
        </div>
        <Link href={`/instructor/courses/${course.id}/gradebook`} className="btn-ghost">
          Open Gradebook &rarr;
        </Link>
      </div>

      <Flash msg={searchParams.msg} error={searchParams.error} />

      {/* Existing assignments */}
      <div className="space-y-3">
        {assignments.map((a) => (
          <div key={a.id} className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-medium text-main">{a.title}</h2>
                <p className="text-sm text-muted">
                  Due {formatDateTime(a.due_at)} &middot; max {a.max_score ?? 100} points
                  {a.allow_resubmit ? " · Resubmits allowed" : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Link href={`/instructor/assignments/${a.id}`} className="btn-ghost">
                  Submissions ({a.submission_count ?? 0})
                </Link>
                <form action={deleteAssignment}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="course_id" value={course.id} />
                  <button className="btn-danger">Delete</button>
                </form>
              </div>
            </div>

            <details className="rounded-xl border border-border/60 bg-surface-2/50 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-primary">
                Edit assignment details
              </summary>
              <form action={updateAssignment} className="mt-3 space-y-3">
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="course_id" value={course.id} />
                <input name="title" defaultValue={a.title} required className="input" />
                <textarea
                  name="instructions"
                  rows={3}
                  defaultValue={a.instructions ?? ""}
                  placeholder="Instructions"
                  className="input"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-muted">
                    Due date and time
                    <input
                      name="due_at"
                      type="datetime-local"
                      defaultValue={toDateTimeLocal(a.due_at)}
                      required
                      className="input mt-1"
                    />
                  </label>
                  <label className="block text-xs font-medium text-muted">
                    Maximum score
                    <input
                      name="max_score"
                      type="number"
                      min={1}
                      defaultValue={a.max_score ?? 100}
                      className="input mt-1"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted">
                  <input
                    name="allow_resubmit"
                    type="checkbox"
                    defaultChecked={!!a.allow_resubmit}
                  />
                  Allow students to resubmit
                </label>
                <button className="btn-ghost text-xs">Save changes</button>
              </form>
            </details>
          </div>
        ))}
        {assignments.length === 0 && <p className="text-muted">No assignments yet.</p>}
      </div>

      {/* New assignment form */}
      <form action={createAssignment} className="card max-w-2xl space-y-3">
        <h2 className="font-semibold text-main">New assignment</h2>
        <input type="hidden" name="course_id" value={course.id} />
        <input name="title" placeholder="Title" required className="input" />
        <textarea name="instructions" rows={4} placeholder="Instructions" className="input" />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-main">
            Due date and time
            <input name="due_at" type="datetime-local" required className="input mt-1" />
          </label>
          <label className="block text-sm font-medium text-main">
            Maximum score
            <input name="max_score" type="number" min={1} defaultValue={100} className="input mt-1" />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input name="allow_resubmit" type="checkbox" /> Allow students to resubmit
        </label>
        <button className="btn">Create assignment</button>
      </form>
    </div>
  );
}
