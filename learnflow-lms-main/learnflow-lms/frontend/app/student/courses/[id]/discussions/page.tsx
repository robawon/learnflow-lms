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

// Student course Q&A forum page: loads discussion posts via Express GET /courses/:id/discussions.
export default async function StudentCourseDiscussions({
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
        href={`/student/courses/${discussions.course.id}`}
        className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-main"
      >
        &larr; Back to {discussions.course.title}
      </Link>

      <PageHeader
        title={`Discussions · ${discussions.course.title}`}
        subtitle="Ask questions, share notes, and collaborate with classmates and your instructor."
      />

      <DiscussionThread
        targetType="course"
        targetId={discussions.course.id}
        initialPosts={discussions.data}
        currentUserId={profile.id}
        canModerate={false}
      />
    </div>
  );
}
