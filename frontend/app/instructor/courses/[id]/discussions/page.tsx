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

// Instructor course discussions moderation page: loads posts & flagged messages via Express.
export default async function InstructorCourseDiscussions({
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
          href={`/instructor/courses/${params.id}`}
          className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
        >
          &larr; Back to course
        </Link>
        <div className="card space-y-3 py-10 text-center">
          <h1 className="font-serif text-2xl font-bold text-main">Discussions unavailable</h1>
          <p className="text-sm text-muted">
            We couldn&apos;t load discussions for this course right now. Please try again in a moment.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <Link
        href={`/instructor/courses/${course.id}`}
        className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
      >
        &larr; Back to {course.title}
      </Link>

      <PageHeader
        title={`Course Discussions · ${course.title}`}
        subtitle="Answer student questions and review any flagged messages."
      />

      <DiscussionThread
        targetType="course"
        targetId={course.id}
        initialPosts={posts}
        currentUserId={profile.id}
        canModerate={true}
      />
    </div>
  );
}
