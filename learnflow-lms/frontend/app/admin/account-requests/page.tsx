import { redirect } from "next/navigation";
import AdminAccountRequestsClient from "@/components/lms/AdminAccountRequestsClient";
import type { AccountRequestSummary } from "@/components/lms/DeptAccountRequestsClient";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import type { Department } from "@/lib/types";

// Admin Account Requests & Account Generator page.
export default async function AdminAccountRequestsPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let requests: AccountRequestSummary[] = [];
  let departments: Department[] = [];
  let provisioningConfigured = false;
  let loadError: string | undefined;

  const [reqRes, deptRes, statusRes] = await Promise.all([
    serverApiFetchPaginated<AccountRequestSummary>("/admin/account-requests?page=1&pageSize=50", { token })
      .then((res) => ({ ok: true as const, data: res.data }))
      .catch((err) => ({
        ok: false as const,
        message: err instanceof Error ? err.message : "Could not load account requests.",
      })),
    serverApiFetchPaginated<Department>("/admin/departments?page=1&pageSize=200", { token }).catch(() => ({
      data: [] as Department[],
    })),
    serverApiFetch<{ configured: boolean }>("/admin/provisioning-status", { token }).catch(() => ({
      configured: false,
    })),
  ]);

  if (reqRes.ok) {
    requests = reqRes.data;
  } else {
    loadError = reqRes.message;
  }
  departments = deptRes.data;
  provisioningConfigured = Boolean(statusRes.configured);

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Accounts & Requests"
        subtitle="Review department-head requests, generate institutional accounts, and download one-time CSV/PDF credential slips."
      />
      <AdminAccountRequestsClient
        initialRequests={requests}
        departments={departments}
        provisioningConfigured={provisioningConfigured}
        initialError={loadError}
      />
    </div>
  );
}
