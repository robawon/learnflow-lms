import { redirect } from "next/navigation";
import AdminDepartmentsClient from "@/components/lms/AdminDepartmentsClient";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import type { Department } from "@/lib/types";

// Admin Departments management page.
export default async function AdminDepartmentsPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let departments: Department[] = [];
  let loadError: string | undefined;

  try {
    const res = await serverApiFetchPaginated<Department>("/admin/departments?page=1&pageSize=200", {
      token,
    });
    departments = res.data;
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Could not load departments.";
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Departments"
        subtitle="Manage academic departments used to organize courses, department heads, and users."
      />
      <AdminDepartmentsClient initialDepartments={departments} initialError={loadError} />
    </div>
  );
}
