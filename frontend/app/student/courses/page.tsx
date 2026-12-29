import Link from "next/link";
import { redirect } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import LoadErrorBanner from "@/components/ui/LoadErrorBanner";
import StatusBadge from "@/components/ui/StatusBadge";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";

interface EnrolledCourse {
  id: string;
  status: string;
  enrolled_at: string;
  courses: {
    id: string;
    title: string;
    category: string | null;
    description?: string | null;
  } | null;
}

// "My courses" page: lists the student's enrollments from Express GET /me/enrollments.
export default async function MyCourses() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let result;
  try {
    result = await serverApiFetchPaginated<EnrolledCourse>("/me/enrollments?page=1&pageSize=50", { token });
    if (!Array.isArray(result.data)) throw new Error("Invalid API response");
  } catch (error) {
    console.error("Failed to load courses", error);
    return (
      <div className="space-y-6">
        <PageHeader title="My courses" subtitle="Courses you are enrolled in or awaiting approval for." action={<Link href="/courses" className="btn-ghost">Browse catalog</Link>} />
        <LoadErrorBanner resource="your courses" />
      </div>
    );
  }
  const { data: rows } = result;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My courses"
        subtitle="Courses you are enrolled in or awaiting approval for."
        action={
          <Link href="/courses" className="btn-ghost">
            Browse catalog
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {rows.map((r) =>
          r.courses ? (
            <div key={r.id} className="card flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    {r.courses.category ?? "General"}
                  </p>
                  <StatusBadge status={r.status} size="sm" />
                </div>
                <h2 className="mt-1.5 font-serif text-lg font-bold text-main">{r.courses.title}</h2>
                {r.courses.description && (
                  <p className="mt-1 text-xs text-muted line-clamp-2">{r.courses.description}</p>
                )}
              </div>

              <div className="flex items-center gap-3">
                {r.status === "pending" ? (
                  <span className="text-xs font-medium text-warning">
                    Waiting for instructor approval
                  </span>
                ) : (
                  <Link href={`/student/courses/${r.courses.id}`} className="btn text-sm">
                    Open course
                  </Link>
                )}
              </div>
            </div>
          ) : null
        )}
        {rows.length === 0 && (
          <p className="text-muted sm:col-span-2">You are not enrolled in any course yet.</p>
        )}
      </div>
    </div>
  );
}
