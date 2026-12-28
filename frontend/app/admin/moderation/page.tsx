import Link from "next/link";
import { redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import PageHeader from "@/components/ui/PageHeader";
import LoadErrorBanner from "@/components/ui/LoadErrorBanner";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import { formatDateTime } from "@/lib/utils";
import { deleteReportedPost, dismissReportedPost } from "@/modules/lms/actions/admin";

interface ReportedPostRow {
  id: string;
  body: string;
  course_id: string | null;
  group_id: string | null;
  created_at: string;
  profiles?: { id: string; full_name: string; role: string } | null;
  courses?: { id: string; title: string } | null;
  study_groups?: { id: string; name: string } | null;
}

// Administrator content moderation queue for flagged course and study group discussion posts.
export default async function AdminModerationPage({
  searchParams,
}: {
  searchParams: { page?: string; msg?: string; error?: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const page = Math.max(1, Number(searchParams.page ?? 1) || 1);
  let result;
  try {
    result = await serverApiFetchPaginated<ReportedPostRow>(
      `/admin/reported-posts?page=${page}&pageSize=20`, { token }
    );
    if (!Array.isArray(result.data) || !result.meta) throw new Error("Invalid API response");
  } catch (error) {
    console.error("Failed to load reported posts", error);
    return (
      <div className="space-y-6">
        <PageHeader title="Content Moderation" subtitle="Flagged discussion posts awaiting review." />
        <LoadErrorBanner resource="reported posts" />
      </div>
    );
  }
  const { data: posts, meta } = result;

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Content Moderation"
        subtitle={`Flagged discussion posts awaiting review (${meta.total} total).`}
      />

      <Flash msg={searchParams.msg} error={searchParams.error} />

      <div className="space-y-3">
        {posts.map((post) => (
          <article key={post.id} className="card space-y-3 border-danger/30">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-main">{post.profiles?.full_name ?? "User"}</span>
                  {post.profiles?.role && (
                    <span className="rounded bg-surface-2 px-1.5 py-0.5 capitalize text-muted">
                      {post.profiles.role}
                    </span>
                  )}
                  <span className="text-muted">&middot; {formatDateTime(post.created_at)}</span>
                </div>
                <p className="text-xs text-muted">
                  {post.courses
                    ? `Course: ${post.courses.title}`
                    : post.study_groups
                    ? `Study Group: ${post.study_groups.name}`
                    : "Discussion"}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <form action={dismissReportedPost}>
                  <input type="hidden" name="id" value={post.id} />
                  <button type="submit" className="btn-ghost text-xs">
                    Dismiss flag
                  </button>
                </form>
                <form action={deleteReportedPost}>
                  <input type="hidden" name="id" value={post.id} />
                  <button type="submit" className="btn-danger text-xs">
                    Delete post
                  </button>
                </form>
              </div>
            </div>

            <p className="rounded-xl bg-surface-2/60 p-3 text-sm text-main whitespace-pre-wrap">{post.body}</p>
          </article>
        ))}

        {posts.length === 0 && (
          <div className="card py-10 text-center text-sm text-muted">
            No flagged posts awaiting moderation.
          </div>
        )}
      </div>

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted pt-2">
          <span>
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            {meta.page > 1 && (
              <Link href={`/admin/moderation?page=${meta.page - 1}`} className="btn-ghost text-xs">
                &larr; Previous
              </Link>
            )}
            {meta.page < meta.totalPages && (
              <Link href={`/admin/moderation?page=${meta.page + 1}`} className="btn-ghost text-xs">
                Next &rarr;
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
