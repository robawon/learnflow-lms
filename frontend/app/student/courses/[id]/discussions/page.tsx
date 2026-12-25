import Link from "next/link";
import { redirect } from "next/navigation";
import DiscussionThread from "@/components/lms/DiscussionThread";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetch, serverApiFetchRaw } from "@/lib/api/server";
import type { CourseDetail, DiscussionPost, Profile } from "@/lib/types";

interface CourseDiscussionsResponse {
  course?: { id: string; title: string };
  data?: DiscussionPost[];
}

// Student course Q&A forum page: loads discussion posts via Express GET /courses/:id/discussions.
export default async function StudentCourseDiscussions({
  params,
}: {
  params: { id: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [profile, rawDiscussions, fallbackCourse] = await Promise.all([
    serverApiFetch<Profile>("/me", { token }).catch(() => null),
    serverApiFetchRaw<CourseDiscussionsResponse>(`/courses/${params.id}/discussions?page=1&pageSize=100`, {
      token,
    }).catch(() => null),
    serverApiFetch<CourseDetail>(`/courses/${params.id}`, { token }).catch(() => null),
  ]);

  if (!profile) redirect("/login");

  const course =
    rawDiscussions?.course ??
    (fallbackCourse ? { id: fallbackCourse.id, title: fallbackCourse.title } : null);
  const posts = Array.isArray(rawDiscussions?.data)
    ? rawDiscussions.data
    : Array.isArray(rawDiscussions)
      ? (rawDiscussions as unknown as DiscussionPost[])
      : [];

  if (!course) {
    return (
      <div className="space-y-6 animate-fade-in-up">
        <Link
          href={`/student/courses/${params.id}`}
          className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-main"
        >
          &larr; Back to course
        </Link>
        <div className="card space-y-3 py-10 text-center">
          <h1 className="font-serif text-2xl font-bold text-main">Discussions unavailable</h1>
          <p className="text-sm text-muted">
            We couldn&apos;t load discussions for this course right now. Please try again in a moment.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link href={`/student/courses/${params.id}/discussions`} className="btn text-sm">
              Retry
            </Link>
            <Link href={`/student/courses/${params.id}`} className="btn-ghost text-sm">
              Back to course
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <Link
        href={`/student/courses/${course.id}`}
        className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-main"
      >
        &larr; Back to {course.title}
      </Link>

      <PageHeader
        title={`Discussions · ${course.title}`}
        subtitle="Ask questions, share notes, and collaborate with classmates and your instructor."
      />

      <DiscussionThread
        targetType="course"
        targetId={course.id}
        initialPosts={posts}
        currentUserId={profile.id}
        canModerate={false}
      />
    </div>
  );
}
