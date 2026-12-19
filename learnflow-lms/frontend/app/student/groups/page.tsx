import { redirect } from "next/navigation";
import StudyGroupsClient from "@/components/lms/StudyGroupsClient";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import type { StudyGroup } from "@/lib/types";

interface EnrolledItem {
  courses: { id: string; title: string } | null;
}

// Student Study Groups hub: loads accessible study groups and enrolled courses via Express with error handling.
export default async function StudentStudyGroupsPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [groupsAttempt, enrollmentsRes] = await Promise.all([
    serverApiFetchPaginated<StudyGroup>("/study-groups?page=1&pageSize=30", { token })
      .then((res) => ({ ok: true as const, data: res.data }))
      .catch((err) => ({
        ok: false as const,
        message: err instanceof Error ? err.message : "Could not load study groups.",
      })),
    serverApiFetchPaginated<EnrolledItem>("/me/enrollments?status=active&page=1&pageSize=50", {
      token,
    }).catch(() => ({ data: [] as EnrolledItem[] })),
  ]);

  const enrolledCourses = enrollmentsRes.data
    .map((e) => e.courses)
    .filter((c): c is { id: string; title: string } => Boolean(c));

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Study Groups"
        subtitle="Collaborate with peers, share problem sets, and keep each other accountable."
      />
      <StudyGroupsClient
        initialGroups={groupsAttempt.ok ? groupsAttempt.data : []}
        initialError={groupsAttempt.ok ? undefined : groupsAttempt.message}
        enrolledCourses={enrolledCourses}
      />
    </div>
  );
}
