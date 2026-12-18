import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DiscussionThread from "@/components/lms/DiscussionThread";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { DiscussionPost, Profile } from "@/lib/types";

interface CourseDiscussionsResponse {
  course: { id: string; title: string };
  data: DiscussionPost[];
}

// Instructor course discussions moderation page: loads posts & flagged messages via Express.
export default async function InstructorCourseDiscussions({
  params,
}: {
  params: { id: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [profile, discussions] = await Promise.all([
    serverApiFetch<Profile>("/me", { token }),
    serverApiFetch<CourseDiscussionsResponse>(`/courses/${params.id}/discussions?page=1&pageSize=100`, {
      token,
    }).catch(() => null),
  ]);

  if (!discussions) notFound();

  return (
    <div className="space-y-6 animate-fade-in-up">
      <Link
        href={`/instructor/courses/${discussions.course.id}`}
        className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
      >
        &larr; Back to {discussions.course.title}
      </Link>

      <PageHeader
        title={`Course Discussions · ${discussions.course.title}`}
        subtitle="Answer student questions and review any flagged messages."
      />

      <DiscussionThread
        targetType="course"
        targetId={discussions.course.id}
        initialPosts={discussions.data}
        currentUserId={profile.id}
        canModerate={true}
      />
    </div>
  );
}
