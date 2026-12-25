import { redirect } from "next/navigation";
import DeptCoursesClient from "@/components/lms/DeptCoursesClient";
import PageHeader from "@/components/ui/PageHeader";
import {
  getOrEnsureServerProfile,
  getServerAccessToken,
  serverApiFetchPaginated,
} from "@/lib/api/server";
import type { Department } from "@/lib/types";

// Department Head page for managing courses, instructor assignments, bulk student enrollment, and read-only progress.
export default async function DeptCoursesPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const profileResult = await getOrEnsureServerProfile(token);
  const profile = profileResult.profile;
  if (!profile) redirect("/login");

  const departmentsRes = await serverApiFetchPaginated<Department>("/departments?page=1&pageSize=100", {
    token,
  }).catch(() => ({ data: [] as Department[] }));

  const initialDepartmentId =
    profile.department_id || departmentsRes.data[0]?.id || "";

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Courses & Assignments"
        subtitle="Assign instructors and students inside your department and monitor read-only progress."
      />
      <DeptCoursesClient
        isAdmin={profile.role === "admin"}
        departments={departmentsRes.data}
        initialDepartmentId={initialDepartmentId}
      />
    </div>
  );
}
