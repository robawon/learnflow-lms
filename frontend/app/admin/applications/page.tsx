import PageHeader from "@/components/ui/PageHeader";
import InstructorApplicationsQueue from "@/components/lms/InstructorApplicationsQueue";
import { serverApiFetchPaginated } from "@/lib/api/server";
import type { InstructorApplication, PaginationMeta } from "@/lib/types";

// Admin instructor applications review queue page.
export default async function AdminInstructorApplicationsPage() {
  const { data, meta } = await serverApiFetchPaginated<
    InstructorApplication,
    PaginationMeta & { pendingCount?: number }
  >("/admin/instructor-applications?status=pending&page=1&pageSize=20");

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Instructor Applications"
        subtitle="Inspect applicant qualifications, review uploaded CVs, and approve or reject instructor accounts."
      />

      <InstructorApplicationsQueue initialItems={data} initialMeta={meta} />
    </div>
  );
}
