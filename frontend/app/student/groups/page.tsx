import { redirect } from "next/navigation";
import StudyGroupsClient from "@/components/lms/StudyGroupsClient";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import type { StudyGroup } from "@/lib/types";

interface EnrolledItem {
  courses: { id: string; title: string } | null;
}

// Student Study Groups hub: loads accessible study groups and enrolled courses via Express.
export default async function StudentStudyGroupsPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [groupsRes, enrollmentsRes] = await Promise.all([
    serverApiFetchPaginated<StudyGroup>("/study-groups?page=1&pageSize=30", { token }),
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
      <StudyGroupsClient initialGroups={groupsRes.data} enrolledCourses={enrolledCourses} />
    </div>
  );
}
