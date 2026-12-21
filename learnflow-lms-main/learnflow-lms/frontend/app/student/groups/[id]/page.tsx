import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DiscussionThread from "@/components/lms/DiscussionThread";
import PageHeader from "@/components/ui/PageHeader";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { StudyGroupDetail } from "@/lib/types";

// Student study group workspace: shows members list and interactive group discussion thread.
export default async function StudentStudyGroupDetail({
  params,
}: {
  params: { id: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [profileResult, group] = await Promise.all([
    getOrEnsureServerProfile(token),
    serverApiFetch<StudyGroupDetail>(`/study-groups/${params.id}`, { token }).catch(() => null),
  ]);

  if (profileResult.missing) {
    return <ProfileSetupState autoAttempt={false} initialMessage={profileResult.error} />;
  }
  if (!profileResult.profile) {
    redirect(`/login?error=${encodeURIComponent(profileResult.error ?? "Could not load your profile.")}`);
  }
  const profile = profileResult.profile;

  if (!group) notFound();

  const members = group.study_group_members ?? [];

  return (
    <div className="space-y-6 animate-fade-in-up">
      <Link
        href="/student/groups"
        className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-main"
      >
        &larr; Back to all study groups
      </Link>

      <PageHeader
        title={group.name}
        subtitle={
          group.courses?.title
            ? `${group.courses.title}${group.goal ? ` · ${group.goal}` : ""}`
            : group.goal ?? "Peer study group"
        }
      />

      {/* Members roster */}
      <section className="card space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
          Members ({members.length})
        </h2>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <span
              key={m.student_id}
              className="rounded-full border border-border bg-surface-2 px-3 py-1 text-xs font-medium text-main"
            >
              {m.profiles?.full_name ?? "Member"}
              {m.student_id === group.owner_id ? " (Host)" : ""}
            </span>
          ))}
        </div>
      </section>

      {group.is_member ? (
        <DiscussionThread
          targetType="group"
          targetId={group.id}
          initialPosts={group.posts}
          currentUserId={profile.id}
          canModerate={group.owner_id === profile.id}
        />
      ) : (
        <div className="card text-center py-6 text-sm text-muted">
          Join this group from the <Link href="/student/groups" className="text-primary hover:underline">Study Groups</Link> directory to view and post messages.
        </div>
      )}
    </div>
  );
}
