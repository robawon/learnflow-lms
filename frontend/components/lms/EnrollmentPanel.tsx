import Link from "next/link";
import StatusBadge from "@/components/ui/StatusBadge";

// One enrollment row with the student's profile details.
export interface EnrollmentRow {
  id: string;
  status: string;
  profiles: {
    full_name: string;
    email?: string | null;
    user_code?: string | null;
    study_year?: string | null;
    section?: string | null;
  } | null;
}

// Shows an instructor the course's assigned student roster with a link to detailed progress/gradebook.
// Roster additions and removals are managed by the department head or administrator.
export default function EnrollmentPanel({ courseId, rows }: { courseId: string; rows: EnrollmentRow[] }) {
  const active = rows.filter((r) => r.status !== "pending");
  const pending = rows.filter((r) => r.status === "pending");

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-main">Assigned Students ({active.length})</h2>
          <p className="text-xs text-muted">
            Student assignments are managed by your department head or administrator.
          </p>
        </div>
        <Link href={`/instructor/courses/${courseId}/gradebook`} className="btn-ghost text-xs">
          View Progress &amp; Gradebook &rarr;
        </Link>
      </div>

      <div className="card overflow-x-auto p-0">
        {active.length === 0 && pending.length === 0 ? (
          <p className="p-5 text-sm text-muted">
            No students are assigned to this course yet. Ask your department head to assign students.
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-2/70 text-xs uppercase tracking-wider text-muted">
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">ID Code</th>
                <th className="px-4 py-3">Year / Section</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {[...active, ...pending].map((r) => (
                <tr key={r.id} className="hover:bg-surface-2/40">
                  <td className="px-4 py-3">
                    <p className="font-medium text-main">{r.profiles?.full_name ?? "Student"}</p>
                    {r.profiles?.email && (
                      <p className="text-xs text-muted">{r.profiles.email}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-muted">
                    {r.profiles?.user_code ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">
                    {[r.profiles?.study_year, r.profiles?.section].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <StatusBadge status={r.status} size="sm" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
