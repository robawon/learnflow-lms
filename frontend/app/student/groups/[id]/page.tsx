import Link from "next/link";
import { redirect } from "next/navigation";
import DiscussionThread from "@/components/lms/DiscussionThread";
import StudyGroupJoinButton from "@/components/lms/StudyGroupJoinButton";
import PageHeader from "@/components/ui/PageHeader";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { StudyGroupDetail } from "@/lib/types";

// Student study group workspace: shows members list, inline join/leave, friendly error fallback (no blank 404),
// and interactive group discussion thread.
export default async function StudentStudyGroupDetail({
  params,
}: {
  params: { id: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [profileResult, groupAttempt] = await Promise.all([
    getOrEnsureServerProfile(token),
    serverApiFetch<StudyGroupDetail>(`/study-groups/${params.id}`, { token })
      .then((data) => ({ ok: true as const, data }))
      .catch((err) => ({
        ok: false as const,
        message: err instanceof Error ? err.message : "Could not load this study group.",
      })),
  ]);

  if (profileResult.missing) {
    return <ProfileSetupState autoAttempt={false} initialMessage={profileResult.error} />;
  }
  if (!profileResult.profile) {
    redirect(`/login?error=${encodeURIComponent(profileResult.error ?? "Could not load your profile.")}`);
  }
  const profile = profileResult.profile;

  if (!groupAttempt.ok || !groupAttempt.data) {
    const errMsg = !groupAttempt.ok ? groupAttempt.message : "Study group not found.";
    return (
      <div className="space-y-6 animate-fade-in-up">
        <Link
          href="/student/groups"
          className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-main"
        >
          &larr; Back to all study groups
        </Link>

        <div className="card space-y-4 text-center py-12">
          <h1 className="font-serif text-2xl font-bold text-main">Study group unavailable</h1>
          <p className="mx-auto max-w-lg text-sm text-muted leading-relaxed">{errMsg}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link href={`/student/groups/${params.id}`} className="btn text-sm">
              Retry
            </Link>
            <Link href="/student/groups" className="btn-ghost text-sm">
              Browse study groups
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const group = groupAttempt.data;
  const members = group.study_group_members ?? [];
  const isOwner = group.owner_id === profile.id;
  const isMember = Boolean(group.is_member || isOwner);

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
        action={
          !isOwner ? (
            <StudyGroupJoinButton groupId={group.id} isMember={isMember} />
          ) : undefined
        }
      />

      {/* Members roster */}
      <section className="card space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
          Members ({members.length || (isOwner ? 1 : 0)})
        </h2>
        <div className="flex flex-wrap gap-2">
          {members.length > 0 ? (
            members.map((m) => (
              <span
                key={m.student_id}
                className="rounded-full border border-border bg-surface-2 px-3.5 py-1.5 text-xs font-medium text-main"
              >
                {m.profiles?.full_name ?? (m.student_id === profile.id ? profile.full_name : "Member")}
                {m.student_id === group.owner_id ? " (Host)" : ""}
              </span>
            ))
          ) : (
            <span className="rounded-full border border-border bg-surface-2 px-3.5 py-1.5 text-xs font-medium text-main">
              {profile.full_name} {isOwner ? "(Host)" : ""}
            </span>
          )}
        </div>
      </section>

      {isMember ? (
        <DiscussionThread
          targetType="group"
          targetId={group.id}
          initialPosts={group.posts ?? []}
          currentUserId={profile.id}
          canModerate={isOwner || profile.role === "admin"}
        />
      ) : (
        <div className="card flex flex-col items-center justify-center gap-4 text-center py-10">
          <p className="text-sm text-muted">
            Join this study group to view and post messages with your peers.
          </p>
          <StudyGroupJoinButton groupId={group.id} isMember={false} />
        </div>
      )}
    </div>
  );
}
