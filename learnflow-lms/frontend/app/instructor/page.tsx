import Link from "next/link";
import Flash from "@/components/ui/Flash";
import PageHeader from "@/components/ui/PageHeader";
import GlowButton from "@/components/ui/GlowButton";
import StatusBadge from "@/components/ui/StatusBadge";
import { InstructorLiveCards } from "@/components/dashboard/LiveCards";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import type { Course } from "@/lib/types";

// Instructor dashboard: bento teaching overview and course management grid loaded from Express GET /api/v1/courses/mine.
export default async function InstructorHome({
  searchParams,
}: {
  searchParams?: { msg?: string; error?: string };
}) {
  const token = await getServerAccessToken();
  let courses: Course[] = [];
  let loadError: string | undefined;
  try {
    const res = await serverApiFetchPaginated<Course>("/courses/mine?page=1&pageSize=50", { token });
    courses = Array.isArray(res.data) ? res.data : [];
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Could not load your courses.";
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Instructor Dashboard"
        subtitle="Manage your curriculum, author lessons, grade assignments, and mentor enrolled students."
        action={
          <>
            <Link href="/instructor/courses/new">
              <GlowButton variant="primary" size="sm">
                <span>+ New course</span>
              </GlowButton>
            </Link>
            <Link href="/notifications">
              <GlowButton variant="ghost" size="sm">
                Notifications
              </GlowButton>
            </Link>
          </>
        }
      />

      <Flash msg={searchParams?.msg} error={searchParams?.error || loadError} />

      {/* Live Bento Teaching Overview */}
      <InstructorLiveCards />

      {/* Courses Directory Card */}
      <section className="rounded-[24px] border border-border bg-surface p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-sans text-lg font-bold text-main">Your Courses</h2>
            <p className="text-xs text-muted tabular-nums">{courses.length} total course{courses.length === 1 ? "" : "s"}</p>
          </div>
          <Link
            href="/instructor/courses/new"
            className="rounded-full border border-border bg-bg px-3.5 py-1.5 text-xs font-semibold text-main transition hover:border-primary/40 hover:text-primary"
          >
            + Add course
          </Link>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <Link
              key={c.id}
              href={`/instructor/courses/${c.id}`}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-bg/50 p-5 transition hover:border-primary/40 hover:bg-surface-2/40 hover:shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-semibold text-primary truncate">
                    {c.category ?? "General"}
                  </span>
                  <StatusBadge status={c.status} size="sm" />
                </div>

                <h3 className="font-serif text-lg font-bold text-main group-hover:text-primary transition line-clamp-2">
                  {c.title}
                </h3>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-border/70 pt-3 text-xs font-semibold text-muted group-hover:text-primary">
                <span>Open course workspace</span>
                <span className="transition-transform group-hover:translate-x-0.5">&rarr;</span>
              </div>
            </Link>
          ))}

          {courses.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-border bg-bg/40 p-10 text-center space-y-3">
              <h3 className="font-serif text-lg font-bold text-main">No courses created yet</h3>
              <p className="text-sm text-muted max-w-md mx-auto">
                Create your first course to add structured modules, study materials, and assignments.
              </p>
              <Link href="/instructor/courses/new" className="inline-block pt-1">
                <GlowButton variant="primary" size="sm">
                  Create first course
                </GlowButton>
              </Link>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
