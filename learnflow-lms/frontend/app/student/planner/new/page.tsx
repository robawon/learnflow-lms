import Link from "next/link";
import { redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import type { MyAssignmentItem, StudyMethod } from "@/lib/types";
import { formatDateTime, toLocalInputValue } from "@/lib/utils";
import { createSession } from "@/modules/planner/actions";

interface EnrolledCourseRow {
  id: string;
  status: string;
  courses: { id: string; title: string } | null;
}

// "Plan a session" page: loads enrolled courses, upcoming assignments, and study methods from Express.
export default async function NewSessionPage({
  searchParams,
}: {
  searchParams: { assignment?: string; error?: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const now = new Date();

  const [enrollmentsRes, assignmentsRes, methodsRes] = await Promise.all([
    serverApiFetchPaginated<EnrolledCourseRow>("/me/enrollments?page=1&pageSize=50", { token }),
    serverApiFetchPaginated<MyAssignmentItem>("/me/assignments?page=1&pageSize=50", { token }),
    serverApiFetchPaginated<StudyMethod>("/study-methods?page=1&pageSize=50", { token }),
  ]);

  const courses = enrollmentsRes.data
    .filter((e) => e.status === "active" && e.courses)
    .map((e) => e.courses!);

  const assignments = assignmentsRes.data.filter((a) => new Date(a.due_at) >= now);
  const methods = methodsRes.data;

  // Default start: tomorrow at 18:00.
  const start = new Date(now.getTime() + 86400000);
  start.setHours(18, 0, 0, 0);

  const preselected = searchParams.assignment ? `a:${searchParams.assignment}` : "";

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Plan a study session"
        subtitle="Pick what you study and when. The planner suggests how."
        action={
          <Link href="/student/planner" className="btn-ghost text-sm">
            &larr; Back to planner
          </Link>
        }
      />

      <Flash error={searchParams.error} />

      <form action={createSession} className="card space-y-4">
        <label className="block text-sm font-medium text-main">
          What are you studying?
          <select name="target" required defaultValue={preselected} className="input mt-1">
            <option value="" disabled>
              Choose an assignment or a course
            </option>
            {assignments.length > 0 && (
              <optgroup label="Assignments due">
                {assignments.map((a) => (
                  <option key={a.id} value={`a:${a.id}`}>
                    {a.courses?.title ?? "Course"}: {a.title} (due {formatDateTime(a.due_at)})
                  </option>
                ))}
              </optgroup>
            )}
            {courses.length > 0 && (
              <optgroup label="Courses">
                {courses.map((c) => (
                  <option key={c.id} value={`c:${c.id}`}>
                    {c.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>

        <label className="block text-sm font-medium text-main">
          Session title
          <input name="title" required placeholder="e.g. Revise chapter 3" className="input mt-1" />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-main">
            Start
            <input
              name="planned_start"
              type="datetime-local"
              required
              defaultValue={toLocalInputValue(start)}
              className="input mt-1"
            />
          </label>
          <label className="block text-sm font-medium text-main">
            Length (minutes)
            <input
              name="planned_minutes"
              type="number"
              min={10}
              step={5}
              defaultValue={60}
              required
              className="input mt-1"
            />
          </label>
        </div>

        <label className="block text-sm font-medium text-main">
          How confident do you feel about this topic? (1 = not at all, 5 = very)
          <input
            name="confidence"
            type="range"
            min={1}
            max={5}
            defaultValue={3}
            className="mt-1 w-full accent-primary"
          />
        </label>

        <label className="block text-sm font-medium text-main">
          Study method
          <select name="method_id" defaultValue="auto" className="input mt-1">
            <option value="auto">Let the planner choose (recommended)</option>
            {methods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>

        <button className="btn">Plan session</button>
      </form>
    </div>
  );
}
