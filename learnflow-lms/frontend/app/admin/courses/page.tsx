import Link from "next/link";
import { redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import PageHeader from "@/components/ui/PageHeader";
import StatusBadge from "@/components/ui/StatusBadge";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import { setCourseStatusAdmin } from "@/modules/lms/actions/admin";

interface AdminCourseRow {
  id: string;
  title: string;
  status: "draft" | "published" | "archived";
  category: string | null;
  profiles?: { full_name: string } | null;
}

// Administrator course oversight: lists all courses and allows publishing, drafting, or archiving.
export default async function AdminCourses({
  searchParams,
}: {
  searchParams: { q?: string; page?: string; msg?: string; error?: string };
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

  let courses: AdminCourseRow[] = [];
  let meta = { page, pageSize: 20, total: 0, totalPages: 1 };
  let loadError: string | undefined;

  try {
    const res = await serverApiFetchPaginated<AdminCourseRow>(
      `/admin/courses?${params.toString()}`,
      { token }
    );
    courses = res.data;
    meta = res.meta ?? meta;
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Could not load courses from the server.";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Courses"
        subtitle={`Every course on the platform (${meta.total} total).`}
      />

      <Flash msg={searchParams.msg} error={searchParams.error ?? loadError} />

      <form className="flex flex-wrap gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search courses by title..."
          className="input max-w-sm"
        />
        <button type="submit" className="btn-ghost">
          Search
        </button>
      </form>

      <div className="space-y-3">
        {courses.map((c) => (
          <div key={c.id} className="card flex flex-wrap items-center justify-between gap-3">
            <div>
              <Link href={`/courses/${c.id}`} className="font-semibold text-main hover:text-primary hover:underline">
                {c.title}
              </Link>
              <p className="text-sm text-muted">
                {c.category ?? "General"} &middot; {c.profiles?.full_name ?? "Unknown instructor"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={c.status} />
              {(["published", "draft", "archived"] as const)
                .filter((s) => s !== c.status)
                .map((s) => (
                  <form key={s} action={setCourseStatusAdmin}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="status" value={s} />
                    <button type="submit" className="btn-ghost text-xs">
                      {s === "published" ? "Publish" : s === "draft" ? "Move to draft" : "Archive"}
                    </button>
                  </form>
                ))}
            </div>
          </div>
        ))}
        {courses.length === 0 && <p className="text-muted">No courses match your search.</p>}
      </div>

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted pt-2">
          <span>
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            {meta.page > 1 && (
              <Link
                href={`/admin/courses?${new URLSearchParams({ q, page: String(meta.page - 1) }).toString()}`}
                className="btn-ghost text-xs"
              >
                &larr; Previous
              </Link>
            )}
            {meta.page < meta.totalPages && (
              <Link
                href={`/admin/courses?${new URLSearchParams({ q, page: String(meta.page + 1) }).toString()}`}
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
