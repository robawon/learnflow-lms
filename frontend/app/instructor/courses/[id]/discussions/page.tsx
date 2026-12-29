import Link from "next/link";
import { redirect } from "next/navigation";
import DiscussionThread from "@/components/lms/DiscussionThread";
import PageHeader from "@/components/ui/PageHeader";
import LoadErrorBanner from "@/components/ui/LoadErrorBanner";
import { ApiClientError } from "@/lib/api/client";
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

  // Only an expired/invalid session should send the user back to login.
  // Network and server errors should remain visible on this page.
  let profile: Profile;
  let rawDiscussions: CourseDiscussionsResponse | DiscussionPost[];
  let course: { id: string; title: string };
  try {
    profile = await serverApiFetch<Profile>("/me", { token });
    rawDiscussions = await serverApiFetchRaw<CourseDiscussionsResponse | DiscussionPost[]>(
      `/courses/${params.id}/discussions?page=1&pageSize=100`, { token }
    );
    if (!rawDiscussions || (!Array.isArray(rawDiscussions) && !Array.isArray(rawDiscussions.data))) {
      throw new Error("Invalid discussions response");
    }
    if (!Array.isArray(rawDiscussions) && rawDiscussions.course) {
      course = rawDiscussions.course;
    } else {
      const fallbackCourse = await serverApiFetch<CourseDetail>(`/courses/${params.id}`, { token });
      course = { id: fallbackCourse.id, title: fallbackCourse.title };
    }
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) redirect("/login");
    console.error("Failed to load instructor discussions", error);
    return (
      <div className="space-y-6 animate-fade-in-up">
        <Link href={`/instructor/courses/${params.id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline">
          &larr; Back to course
        </Link>
        <PageHeader title="Course Discussions" subtitle="Answer student questions and review any flagged messages." />
        <LoadErrorBanner resource="discussions for this course" />
      </div>
    );
  }

  const posts = Array.isArray(rawDiscussions) ? rawDiscussions : rawDiscussions.data ?? [];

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
